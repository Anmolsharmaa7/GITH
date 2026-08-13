import crypto from 'crypto';
import mongoose from 'mongoose';
import Razorpay from 'razorpay';
import Stripe from 'stripe';
import { env } from '../config/env.js';
import { Booking } from '../models/Booking.js';
import { Payment } from '../models/Payment.js';
import { ApiError } from '../utils/ApiError.js';
import { cents } from '../utils/formatters.js';
import { generateTicketQr } from './qrService.js';
import { sendBookingConfirmationEmail } from './emailService.js';

export const getStripeClient = () => {
  if (!env.STRIPE_SECRET_KEY) {
    throw new ApiError(503, 'Stripe is not configured');
  }
  return new Stripe(env.STRIPE_SECRET_KEY);
};

export const getRazorpayClient = () => {
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
    throw new ApiError(503, 'Razorpay is not configured');
  }
  return new Razorpay({
    key_id: env.RAZORPAY_KEY_ID,
    key_secret: env.RAZORPAY_KEY_SECRET
  });
};

const assertBookingPayable = (booking, userId) => {
  if (!booking) throw new ApiError(404, 'Booking not found');
  if (String(booking.user) !== String(userId)) throw new ApiError(403, 'Cannot pay for another user booking');
  if (booking.status !== 'pending') throw new ApiError(409, `Booking is already ${booking.status}`);
  if (booking.expiresAt && booking.expiresAt <= new Date()) {
    throw new ApiError(410, 'Booking has expired');
  }
};

export const createStripeCheckout = async ({ bookingId, user }) => {
  const stripe = getStripeClient();
  const booking = await Booking.findById(bookingId).populate('event', 'title bannerUrl');
  assertBookingPayable(booking, user._id);

  const payment = await Payment.create({
    booking: booking._id,
    user: booking.user,
    event: booking.event._id,
    provider: 'stripe',
    amount: booking.totalAmount,
    currency: booking.currency,
    status: 'pending'
  });

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    payment_method_types: ['card'],
    customer_email: user.email,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: booking.currency.toLowerCase(),
          unit_amount: cents(booking.totalAmount),
          product_data: {
            name: `${booking.event.title} - ${booking.ticketTierSnapshot.name}`,
            images: booking.event.bannerUrl ? [booking.event.bannerUrl] : undefined
          }
        }
      }
    ],
    metadata: {
      bookingId: String(booking._id),
      paymentId: String(payment._id)
    },
    success_url: `${env.FRONTEND_URL}/checkout/success?bookingId=${booking._id}`,
    cancel_url: `${env.FRONTEND_URL}/checkout/cancel?bookingId=${booking._id}`
  });

  payment.providerSessionId = session.id;
  payment.rawResponse = session;
  await payment.save();

  booking.payment = payment._id;
  booking.paymentProvider = 'stripe';
  await booking.save();

  return { sessionId: session.id, url: session.url };
};

export const createRazorpayOrder = async ({ bookingId, user }) => {
  const razorpay = getRazorpayClient();
  const booking = await Booking.findById(bookingId);
  assertBookingPayable(booking, user._id);

  if (booking.currency !== 'INR') {
    throw new ApiError(422, 'Razorpay UPI payments require INR currency');
  }

  const payment = await Payment.create({
    booking: booking._id,
    user: booking.user,
    event: booking.event,
    provider: 'razorpay',
    amount: booking.totalAmount,
    currency: booking.currency,
    status: 'pending'
  });

  const order = await razorpay.orders.create({
    amount: cents(booking.totalAmount),
    currency: booking.currency,
    receipt: booking.bookingCode,
    notes: {
      bookingId: String(booking._id),
      paymentId: String(payment._id)
    }
  });

  payment.providerOrderId = order.id;
  payment.rawResponse = order;
  await payment.save();

  booking.payment = payment._id;
  booking.paymentProvider = 'razorpay';
  await booking.save();

  return {
    key: env.RAZORPAY_KEY_ID,
    order
  };
};

export const verifyRazorpaySignature = ({ orderId, paymentId, signature }) => {
  const expected = crypto
    .createHmac('sha256', env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  const expectedBuffer = Buffer.from(expected);
  const signatureBuffer = Buffer.from(signature || '');

  if (
    expectedBuffer.length !== signatureBuffer.length ||
    !crypto.timingSafeEqual(expectedBuffer, signatureBuffer)
  ) {
    throw new ApiError(400, 'Invalid Razorpay payment signature');
  }
};

export const finalizeBookingPayment = async ({
  bookingId,
  provider,
  providerPaymentId,
  providerOrderId,
  providerSessionId,
  providerSignature,
  rawResponse
}) => {
  const session = await mongoose.startSession();
  let confirmedBooking;

  try {
    await session.withTransaction(async () => {
      const booking = await Booking.findById(bookingId).session(session);
      if (!booking) throw new ApiError(404, 'Booking not found');

      if (booking.status === 'confirmed' || booking.status === 'checked_in') {
        confirmedBooking = booking;
        return;
      }

      if (booking.status !== 'pending') {
        throw new ApiError(409, `Booking is ${booking.status}`);
      }

      const payment = await Payment.findOneAndUpdate(
        {
          booking: booking._id,
          provider,
          ...(providerOrderId ? { providerOrderId } : {})
        },
        {
          $set: {
            providerPaymentId,
            providerOrderId,
            providerSessionId,
            providerSignature,
            rawResponse,
            status: 'succeeded'
          },
          $setOnInsert: {
            user: booking.user,
            event: booking.event,
            amount: booking.totalAmount,
            currency: booking.currency
          }
        },
        {
          new: true,
          upsert: true,
          session
        }
      );

      booking.status = 'confirmed';
      booking.payment = payment._id;
      booking.qrCode = await generateTicketQr(booking);
      booking.expiresAt = undefined;
      await booking.save({ session });
      confirmedBooking = booking;
    });
  } finally {
    await session.endSession();
  }

  if (confirmedBooking?.status === 'confirmed') {
    sendBookingConfirmationEmail(confirmedBooking).catch((error) => {
      console.error('Booking confirmation email failed:', error.message);
    });
  }

  return confirmedBooking;
};
