import { User } from '../models/User.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { toPublicUser } from '../utils/formatters.js';
import { env } from '../config/env.js';

export const getMe = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    user: toPublicUser(req.currentUser)
  });
});

export const syncUser = asyncHandler(async (req, res) => {
  const isSeedAdmin = env.SERVER_ADMIN_CLERK_IDS.includes(req.currentUser.clerkId);
  const update = {
    email: req.body.email,
    name: req.body.name,
    imageUrl: req.body.imageUrl || '',
    lastLoginAt: new Date()
  };

  if (isSeedAdmin) {
    update.role = 'admin';
  }

  const user = await User.findByIdAndUpdate(req.currentUser._id, update, {
    new: true,
    runValidators: true
  });

  res.json({
    success: true,
    user: toPublicUser(user)
  });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const update = {};
  if (req.body.name) update.name = req.body.name;
  if (req.body.email) update.email = req.body.email;
  if (req.body.imageUrl !== undefined) update.imageUrl = req.body.imageUrl || '';

  const user = await User.findByIdAndUpdate(
    req.currentUser._id,
    update,
    { new: true, runValidators: true }
  );

  res.json({
    success: true,
    user: toPublicUser(user)
  });
});
