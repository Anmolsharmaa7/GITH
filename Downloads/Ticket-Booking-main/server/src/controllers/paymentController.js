import crypto from 'crypto';
import { env } from '../config/env.js';
import { Booking } from '../models/Booking.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { bookingIdSchema, razorpayVerifySchema } from '../utils/validators.js';
import {
  createRazorpayOrder,
  createStripeCheckout,
  finalizeBookingPayment,
  getStripeClient,
  verifyRazorpaySignature
} from '../services/paymentService.js';

export const createStripeSession = asyncHandler(async (req, res) => {
  const { bookingId } = bookingIdSchema.parse(req.body);
  const checkout = await createStripeCheckout({ bookingId, user: req.currentUser });

  res.status(201).json({
    success: true,
    checkout
  });
});

export const createRazorpayPaymentOrder = asyncHandler(async (req, res) => {
  const { bookingId } = bookingIdSchema.parse(req.body);
  const razorpay = await createRazorpayOrder({ bookingId, user: req.currentUser });

  res.status(201).json({
    success: true,
    razorpay
  });
});

export const verifyRazorpayPayment = asyncHandler(async (req, res) => {
  const input = razorpayVerifySchema.parse(req.body);
  verifyRazorpaySignature({
    orderId: input.razorpay_order_id,
    paymentId: input.razorpay_payment_id,
    signature: input.razorpay_signature
  });

  const booking = await finalizeBookingPayment({
    bookingId: input.bookingId,
    provider: 'razorpay',
    providerPaymentId: input.razorpay_payment_id,
    providerOrderId: input.razorpay_order_id,
    providerSignature: input.razorpay_signature,
    rawResponse: input
  });

  res.json({
    success: true,
    booking
  });
});

export const stripeWebhook = asyncHandler(async (req, res) => {
  const stripe = getStripeClient();
  const signature = req.headers['stripe-signature'];

  if (!env.STRIPE_WEBHOOK_SECRET) {
    throw new ApiError(503, 'Stripe webhook secret is not configured');
  }

  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, signature, env.STRIPE_WEBHOOK_SECRET);
  } catch (error) {
    throw new ApiError(400, `Stripe webhook error: ${error.message}`);
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    const bookingId = session.metadata?.bookingId;
    if (bookingId) {
      await finalizeBookingPayment({
        bookingId,
        provider: 'stripe',
        providerPaymentId: session.payment_intent,
        providerSessionId: session.id,
        rawResponse: session
      });
    }
  }

  res.json({ received: true });
});

export const razorpayWebhook = asyncHandler(async (req, res) => {
  if (!env.RAZORPAY_WEBHOOK_SECRET) {
    throw new ApiError(503, 'Razorpay webhook secret is not configured');
  }

  const signature = req.headers['x-razorpay-signature'];
  const body = req.body.toString('utf8');
  const expected = crypto
    .createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET)
    .update(body)
    .digest('hex');
  const expectedBuffer = Buffer.from(expected);
  const signatureBuffer = Buffer.from(signature || '');

  if (
    !signature ||
    expectedBuffer.length !== signatureBuffer.length ||
    !crypto.timingSafeEqual(expectedBuffer, signatureBuffer)
  ) {
    throw new ApiError(400, 'Invalid Razorpay webhook signature');
  }

  const event = JSON.parse(body);
  if (event.event === 'payment.captured') {
    const payment = event.payload.payment.entity;
    const bookingId = payment.notes?.bookingId;

    if (bookingId) {
      await finalizeBookingPayment({
        bookingId,
        provider: 'razorpay',
        providerPaymentId: payment.id,
        providerOrderId: payment.order_id,
        rawResponse: event
      });
    }
  }

  res.json({ received: true });
});

export const getPaymentStatus = asyncHandler(async (req, res) => {
  const booking = await Booking.findById(req.params.bookingId).populate('payment');
  if (!booking) throw new ApiError(404, 'Booking not found');
  if (String(booking.user) !== String(req.currentUser._id) && req.currentUser.role !== 'admin') {
    throw new ApiError(403, 'You cannot access this payment');
  }

  res.json({
    success: true,
    bookingStatus: booking.status,
    payment: booking.payment || null
  });
});
