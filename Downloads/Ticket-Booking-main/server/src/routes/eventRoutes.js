import { Router } from 'express';
import {
  createEvent,
  deleteEvent,
  getEventAnalytics,
  getEventBookings,
  getEventById,
  getOrganizerEvents,
  listEvents,
  updateEvent
} from '../controllers/eventController.js';
import { authenticate, requireOrganizerOrAdmin } from '../middleware/auth.js';
import { eventBannerUpload } from '../middleware/upload.js';

const router = Router();

router.get('/', listEvents);
router.get('/organizer/me', authenticate, requireOrganizerOrAdmin, getOrganizerEvents);
router.post('/', authenticate, requireOrganizerOrAdmin, eventBannerUpload, createEvent);
router.get('/:id/bookings', authenticate, requireOrganizerOrAdmin, getEventBookings);
router.get('/:id/analytics', authenticate, requireOrganizerOrAdmin, getEventAnalytics);
router.get('/:id', getEventById);
router.patch('/:id', authenticate, requireOrganizerOrAdmin, eventBannerUpload, updateEvent);
router.delete('/:id', authenticate, requireOrganizerOrAdmin, deleteEvent);

export default router;
