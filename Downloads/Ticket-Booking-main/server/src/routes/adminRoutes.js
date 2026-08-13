import { Router } from 'express';
import {
  listAllEvents,
  listUsers,
  moderateEvent,
  platformAnalytics,
  updateUserRole
} from '../controllers/adminController.js';
import { authenticate, requireAdmin } from '../middleware/auth.js';

const router = Router();

router.use(authenticate, requireAdmin);
router.get('/users', listUsers);
router.patch('/users/:id', updateUserRole);
router.get('/events', listAllEvents);
router.patch('/events/:id/moderate', moderateEvent);
router.get('/analytics', platformAnalytics);

export default router;
