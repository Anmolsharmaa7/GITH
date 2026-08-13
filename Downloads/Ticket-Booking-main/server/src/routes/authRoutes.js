import { Router } from 'express';
import { getMe, syncUser, updateProfile } from '../controllers/authController.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { syncUserSchema } from '../utils/validators.js';

const router = Router();

router.get('/me', authenticate, getMe);
router.post('/sync', authenticate, validate(syncUserSchema), syncUser);
router.patch('/profile', authenticate, validate(syncUserSchema.partial()), updateProfile);

export default router;
