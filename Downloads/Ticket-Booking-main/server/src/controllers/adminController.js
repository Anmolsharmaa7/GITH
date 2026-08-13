import { Booking } from '../models/Booking.js';
import { Event } from '../models/Event.js';
import { Payment } from '../models/Payment.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getPagination, toPublicUser } from '../utils/formatters.js';
import { moderateEventSchema, roleUpdateSchema } from '../utils/validators.js';

export const listUsers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = {};

  if (req.query.role) filter.role = req.query.role;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.search) {
    filter.$or = [
      { name: new RegExp(req.query.search, 'i') },
      { email: new RegExp(req.query.search, 'i') }
    ];
  }

  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter)
  ]);

  res.json({
    success: true,
    users: users.map(toPublicUser),
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit)
    }
  });
});

export const updateUserRole = asyncHandler(async (req, res) => {
  const input = roleUpdateSchema.parse(req.body);
  const user = await User.findById(req.params.id);
  if (!user) throw new ApiError(404, 'User not found');

  user.role = input.role;
  if (input.status) user.status = input.status;
  await user.save();

  res.json({
    success: true,
    user: toPublicUser(user)
  });
});

export const listAllEvents = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = {};
  if (req.query.status) filter.status = req.query.status;

  const [events, total] = await Promise.all([
    Event.find(filter).populate('organizer', 'name email').sort({ createdAt: -1 }).skip(skip).limit(limit),
    Event.countDocuments(filter)
  ]);

  res.json({
    success: true,
    events,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit)
    }
  });
});

export const moderateEvent = asyncHandler(async (req, res) => {
  const input = moderateEventSchema.parse(req.body);
  const event = await Event.findById(req.params.id);
  if (!event) throw new ApiError(404, 'Event not found');

  event.status = input.status;
  event.moderationNote = input.moderationNote || '';
  if (input.status === 'cancelled') event.deletedAt = new Date();
  await event.save();

  res.json({
    success: true,
    event
  });
});

export const platformAnalytics = asyncHandler(async (_req, res) => {
  const [users, events, bookings, payments, revenue] = await Promise.all([
    User.countDocuments(),
    Event.countDocuments({ deletedAt: { $exists: false } }),
    Booking.countDocuments(),
    Payment.countDocuments({ status: 'succeeded' }),
    Payment.aggregate([
      { $match: { status: 'succeeded' } },
      {
        $group: {
          _id: '$currency',
          revenue: { $sum: '$amount' },
          payments: { $sum: 1 }
        }
      }
    ])
  ]);

  const eventStatus = await Event.aggregate([
    {
      $group: {
        _id: '$status',
        count: { $sum: 1 }
      }
    }
  ]);

  res.json({
    success: true,
    analytics: {
      users,
      events,
      bookings,
      successfulPayments: payments,
      revenue,
      eventStatus
    }
  });
});
