import mongoose from 'mongoose';
import { Event } from '../models/Event.js';
import { Booking } from '../models/Booking.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getPagination } from '../utils/formatters.js';
import { slugify } from '../utils/slugify.js';
import { eventInputSchema, eventUpdateSchema } from '../utils/validators.js';
import { env } from '../config/env.js';

const parseMaybeJson = (value, fallback) => {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch (_error) {
    throw new ApiError(422, 'Invalid event JSON payload');
  }
};

const normalizeEventPayload = (req) => ({
  ...req.body,
  location: parseMaybeJson(req.body.location, undefined),
  dateTime: parseMaybeJson(req.body.dateTime, undefined),
  ticketTiers: parseMaybeJson(req.body.ticketTiers, undefined)
});

const buildBannerUrl = (file) => {
  if (!file) return '';
  return `${env.API_PUBLIC_URL}/uploads/events/${file.filename}`;
};

const assertEventOwner = (event, user) => {
  if (!event) throw new ApiError(404, 'Event not found');
  if (user.role !== 'admin' && String(event.organizer) !== String(user._id)) {
    throw new ApiError(403, 'You can manage only your own events');
  }
};

const buildDiscoveryFilter = (query) => {
  const filter = {
    status: 'published',
    deletedAt: { $exists: false }
  };

  if (query.search) {
    filter.$text = { $search: query.search };
  }

  if (query.category) {
    filter.category = query.category;
  }

  if (query.location) {
    filter.$or = [
      { 'location.city': new RegExp(query.location, 'i') },
      { 'location.venue': new RegExp(query.location, 'i') },
      { 'location.country': new RegExp(query.location, 'i') }
    ];
  }

  if (query.date || query.dateFrom || query.dateTo) {
    filter['dateTime.start'] = {};
    if (query.date) {
      const start = new Date(query.date);
      const end = new Date(query.date);
      end.setDate(end.getDate() + 1);
      filter['dateTime.start'].$gte = start;
      filter['dateTime.start'].$lt = end;
    }
    if (query.dateFrom) filter['dateTime.start'].$gte = new Date(query.dateFrom);
    if (query.dateTo) filter['dateTime.start'].$lte = new Date(query.dateTo);
  } else {
    filter['dateTime.start'] = { $gte: new Date() };
  }

  if (query.minPrice || query.maxPrice) {
    const priceFilter = {};
    if (query.minPrice) priceFilter.$gte = Number(query.minPrice);
    if (query.maxPrice) priceFilter.$lte = Number(query.maxPrice);
    filter.ticketTiers = { $elemMatch: { price: priceFilter } };
  }

  return filter;
};

export const listEvents = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = buildDiscoveryFilter(req.query);
  const sort =
    req.query.sort === 'price'
      ? { 'ticketTiers.price': 1 }
      : req.query.search
        ? { score: { $meta: 'textScore' }, 'dateTime.start': 1 }
        : { 'dateTime.start': 1 };

  const projection = req.query.search ? { score: { $meta: 'textScore' } } : {};
  const [events, total] = await Promise.all([
    Event.find(filter, projection)
      .populate('organizer', 'name imageUrl')
      .sort(sort)
      .skip(skip)
      .limit(limit),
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

export const getEventById = asyncHandler(async (req, res) => {
  const event = await Event.findOne({
    $or: [
      mongoose.Types.ObjectId.isValid(req.params.id) ? { _id: req.params.id } : null,
      { slug: req.params.id }
    ].filter(Boolean),
    deletedAt: { $exists: false }
  }).populate('organizer', 'name imageUrl');

  if (!event) throw new ApiError(404, 'Event not found');

  if (event.status !== 'published') {
    const isOwner =
      req.currentUser &&
      (req.currentUser.role === 'admin' || String(event.organizer._id) === String(req.currentUser._id));
    if (!isOwner) throw new ApiError(404, 'Event not found');
  }

  res.json({ success: true, event });
});

export const createEvent = asyncHandler(async (req, res) => {
  const payload = eventInputSchema.parse(normalizeEventPayload(req));
  const bannerUrl = buildBannerUrl(req.file) || payload.imageUrl || '';

  const event = await Event.create({
    ...payload,
    organizer: req.currentUser._id,
    slug: slugify(payload.title),
    bannerUrl,
    status: req.currentUser.role === 'admin' ? payload.status || 'published' : payload.status || 'pending'
  });

  res.status(201).json({
    success: true,
    event
  });
});

export const updateEvent = asyncHandler(async (req, res) => {
  const event = await Event.findById(req.params.id);
  assertEventOwner(event, req.currentUser);

  const payload = eventUpdateSchema.parse(normalizeEventPayload(req));

  if (payload.ticketTiers) {
    const existingById = new Map(event.ticketTiers.map((tier) => [String(tier._id), tier]));
    payload.ticketTiers = payload.ticketTiers.map((tier) => {
      const existing = tier._id ? existingById.get(String(tier._id)) : null;
      const sold = existing?.sold || 0;
      if (tier.quantity < sold) {
        throw new ApiError(422, `${tier.name} quantity cannot be less than already sold tickets`);
      }
      return { ...tier, sold };
    });
  }

  Object.assign(event, payload);

  const bannerUrl = buildBannerUrl(req.file);
  if (bannerUrl) event.bannerUrl = bannerUrl;
  if (payload.title && !event.slug.includes(payload.title.toLowerCase().replace(/[^a-z0-9]+/g, '-'))) {
    event.slug = slugify(payload.title);
  }
  if (req.currentUser.role !== 'admin' && event.status === 'published') {
    event.status = 'pending';
    event.moderationNote = 'Event updated by organizer and is waiting for admin review.';
  }

  await event.save();

  res.json({
    success: true,
    event
  });
});

export const deleteEvent = asyncHandler(async (req, res) => {
  const event = await Event.findById(req.params.id);
  assertEventOwner(event, req.currentUser);

  event.status = 'cancelled';
  event.deletedAt = new Date();
  await event.save();

  res.json({
    success: true,
    message: 'Event cancelled'
  });
});

export const getOrganizerEvents = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = req.currentUser.role === 'admin' ? {} : { organizer: req.currentUser._id };

  if (req.query.status) filter.status = req.query.status;

  const [events, total] = await Promise.all([
    Event.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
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

export const getEventBookings = asyncHandler(async (req, res) => {
  const event = await Event.findById(req.params.id);
  assertEventOwner(event, req.currentUser);

  const bookings = await Booking.find({ event: event._id })
    .populate('user', 'name email imageUrl')
    .populate('payment')
    .sort({ createdAt: -1 });

  res.json({ success: true, bookings });
});

export const getEventAnalytics = asyncHandler(async (req, res) => {
  const event = await Event.findById(req.params.id);
  assertEventOwner(event, req.currentUser);

  const [summary] = await Booking.aggregate([
    {
      $match: {
        event: event._id,
        status: { $in: ['confirmed', 'checked_in'] }
      }
    },
    {
      $group: {
        _id: '$event',
        revenue: { $sum: '$totalAmount' },
        ticketsSold: { $sum: '$quantity' },
        bookings: { $sum: 1 }
      }
    }
  ]);

  res.json({
    success: true,
    analytics: {
      revenue: summary?.revenue || 0,
      ticketsSold: summary?.ticketsSold || 0,
      bookings: summary?.bookings || 0,
      capacity: event.totalCapacity
    }
  });
});
