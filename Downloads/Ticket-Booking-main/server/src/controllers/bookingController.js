import mongoose from 'mongoose';
import { Booking, activeBookingStatuses } from '../models/Booking.js';
import { Event } from '../models/Event.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { bookingInputSchema, scanTicketSchema } from '../utils/validators.js';
import { expireOldPendingBookings, releaseBookingInventory } from '../services/inventoryService.js';
import { verifyTicketQr } from '../services/qrService.js';

const populateBooking = (query) =>
  query
    .populate('event', 'title slug bannerUrl dateTime location organizer')
    .populate('user', 'name email imageUrl')
    .populate('payment');

export const createBooking = asyncHandler(async (req, res) => {
  const input = bookingInputSchema.parse(req.body);
  await expireOldPendingBookings(input.eventId);

  const session = await mongoose.startSession();
  let booking;

  try {
    await session.withTransaction(async () => {
      const duplicate = await Booking.findOne({
        user: req.currentUser._id,
        event: input.eventId,
        status: { $in: activeBookingStatuses }
      }).session(session);

      if (duplicate) {
        throw new ApiError(409, 'You already have an active booking for this event');
      }

      const event = await Event.findOne({
        _id: input.eventId,
        status: 'published',
        deletedAt: { $exists: false }
      }).session(session);

      if (!event) throw new ApiError(404, 'Event not found or unavailable');
      if (event.dateTime.start <= new Date()) throw new ApiError(422, 'Booking is closed for this event');

      const tier = event.ticketTiers.id(input.ticketTierId);
      if (!tier) throw new ApiError(404, 'Ticket tier not found');
      if (input.quantity > tier.maxPerBooking) {
        throw new ApiError(422, `Maximum ${tier.maxPerBooking} tickets allowed for this tier`);
      }

      const available = tier.quantity - tier.sold;
      if (available < input.quantity) {
        throw new ApiError(409, `Only ${available} tickets are available`);
      }

      tier.sold += input.quantity;
      await event.save({ session });

      const [created] = await Booking.create(
        [
          {
            user: req.currentUser._id,
            event: event._id,
            ticketTierId: tier._id,
            ticketTierSnapshot: {
              name: tier.name,
              price: tier.price,
              currency: tier.currency
            },
            quantity: input.quantity,
            totalAmount: tier.price * input.quantity,
            currency: tier.currency,
            paymentProvider: input.paymentProvider,
            expiresAt: new Date(Date.now() + 30 * 60 * 1000)
          }
        ],
        { session }
      );

      booking = created;
    });
  } finally {
    await session.endSession();
  }

  const fullBooking = await populateBooking(Booking.findById(booking._id));

  res.status(201).json({
    success: true,
    booking: fullBooking
  });
});

export const getMyBookings = asyncHandler(async (req, res) => {
  const bookings = await populateBooking(
    Booking.find({ user: req.currentUser._id }).sort({ createdAt: -1 })
  );

  res.json({
    success: true,
    bookings
  });
});

export const getBookingById = asyncHandler(async (req, res) => {
  const booking = await populateBooking(Booking.findById(req.params.id));
  if (!booking) throw new ApiError(404, 'Booking not found');

  const isOwner = String(booking.user._id) === String(req.currentUser._id);
  const isOrganizer =
    req.currentUser.role === 'organizer' &&
    String(booking.event.organizer) === String(req.currentUser._id);

  if (!isOwner && !isOrganizer && req.currentUser.role !== 'admin') {
    throw new ApiError(403, 'You cannot access this booking');
  }

  res.json({
    success: true,
    booking
  });
});

export const cancelBooking = asyncHandler(async (req, res) => {
  const session = await mongoose.startSession();
  let booking;

  try {
    await session.withTransaction(async () => {
      booking = await Booking.findById(req.params.id).session(session);
      if (!booking) throw new ApiError(404, 'Booking not found');
      if (String(booking.user) !== String(req.currentUser._id) && req.currentUser.role !== 'admin') {
        throw new ApiError(403, 'You cannot cancel this booking');
      }
      if (booking.status !== 'pending') {
        throw new ApiError(409, 'Only pending bookings can be cancelled automatically');
      }

      booking = await releaseBookingInventory(booking, session, 'cancelled');
    });
  } finally {
    await session.endSession();
  }

  res.json({
    success: true,
    booking
  });
});

export const scanTicket = asyncHandler(async (req, res) => {
  const { qrData } = scanTicketSchema.parse(req.body);
  const payload = verifyTicketQr(qrData);

  const booking = await Booking.findById(payload.bookingId)
    .populate('event', 'title organizer dateTime location')
    .populate('user', 'name email');

  if (!booking || booking.qrCode?.data !== qrData) throw new ApiError(404, 'Ticket not found');
  if (booking.status === 'checked_in') throw new ApiError(409, 'Ticket already checked in');
  if (booking.status !== 'confirmed') throw new ApiError(409, `Ticket is ${booking.status}`);

  const canScan =
    req.currentUser.role === 'admin' ||
    String(booking.event.organizer) === String(req.currentUser._id);

  if (!canScan) {
    throw new ApiError(403, 'You can scan tickets only for your events');
  }

  booking.status = 'checked_in';
  booking.checkedInAt = new Date();
  await booking.save();

  res.json({
    success: true,
    message: 'Ticket checked in successfully',
    booking
  });
});
