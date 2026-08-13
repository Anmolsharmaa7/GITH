import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

export const syncUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(120),
  imageUrl: z.string().url().optional().or(z.literal(''))
});

const ticketTierInput = z.object({
  _id: objectId.optional(),
  name: z.string().min(2).max(80),
  price: z.coerce.number().min(0),
  currency: z.string().trim().length(3).transform((value) => value.toUpperCase()).default('INR'),
  quantity: z.coerce.number().int().positive(),
  maxPerBooking: z.coerce.number().int().positive().max(20).default(10)
});

const locationInput = z.object({
  venue: z.string().min(2).max(160),
  address: z.string().min(2).max(240),
  city: z.string().min(2).max(100),
  state: z.string().min(2).max(100).optional().or(z.literal('')),
  country: z.string().min(2).max(100)
});

const eventBaseSchema = z.object({
  title: z.string().min(3).max(160),
  description: z.string().min(20).max(5000),
  category: z.string().min(2).max(80),
  location: locationInput,
  dateTime: z.object({
    start: z.coerce.date(),
    end: z.coerce.date()
  }),
  ticketTiers: z.array(ticketTierInput).min(1).max(8),
  imageUrl: z.string().url().optional().or(z.literal('')),
  status: z.enum(['draft', 'pending', 'published']).optional()
});

export const eventInputSchema = eventBaseSchema.refine((data) => data.dateTime.end > data.dateTime.start, {
  message: 'End date must be after start date',
  path: ['dateTime', 'end']
});

export const eventUpdateSchema = eventBaseSchema.partial().refine((data) => {
  if (!data.dateTime?.start || !data.dateTime?.end) return true;
  return data.dateTime.end > data.dateTime.start;
}, {
  message: 'End date must be after start date',
  path: ['dateTime', 'end']
});

export const bookingInputSchema = z.object({
  eventId: objectId,
  ticketTierId: objectId,
  quantity: z.coerce.number().int().positive().max(20),
  paymentProvider: z.enum(['stripe', 'razorpay'])
});

export const bookingIdSchema = z.object({
  bookingId: objectId
});

export const razorpayVerifySchema = z.object({
  bookingId: objectId,
  razorpay_order_id: z.string().min(4),
  razorpay_payment_id: z.string().min(4),
  razorpay_signature: z.string().min(20)
});

export const scanTicketSchema = z.object({
  qrData: z.string().min(20)
});

export const roleUpdateSchema = z.object({
  role: z.enum(['attendee', 'organizer', 'admin']),
  status: z.enum(['active', 'suspended']).optional()
});

export const moderateEventSchema = z.object({
  status: z.enum(['published', 'rejected', 'cancelled']),
  moderationNote: z.string().max(600).optional().or(z.literal(''))
});
