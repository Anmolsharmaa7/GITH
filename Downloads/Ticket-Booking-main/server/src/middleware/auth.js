import { getAuth } from '@clerk/express';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { env } from '../config/env.js';

const roleFromClaims = (claims = {}) =>
  claims?.publicMetadata?.role ||
  claims?.metadata?.role ||
  claims?.role ||
  'attendee';

const emailFromClaims = (claims = {}, clerkId) =>
  claims.email ||
  claims.email_address ||
  claims.primary_email_address ||
  claims?.publicMetadata?.email ||
  `${clerkId}@clerk.local`;

const nameFromClaims = (claims = {}) =>
  claims.name ||
  [claims.first_name, claims.last_name].filter(Boolean).join(' ') ||
  claims?.publicMetadata?.name ||
  'TicketPro User';

export const authenticate = asyncHandler(async (req, _res, next) => {
  const auth = getAuth(req);

  if (!auth?.userId) {
    throw new ApiError(401, 'Authentication required');
  }

  const isSeedAdmin = env.SERVER_ADMIN_CLERK_IDS.includes(auth.userId);
  let user = await User.findOne({ clerkId: auth.userId });

  if (!user) {
    const role = isSeedAdmin ? 'admin' : roleFromClaims(auth.sessionClaims);
    user = await User.create({
      clerkId: auth.userId,
      email: emailFromClaims(auth.sessionClaims, auth.userId),
      name: nameFromClaims(auth.sessionClaims),
      role: ['attendee', 'organizer', 'admin'].includes(role) ? role : 'attendee',
      lastLoginAt: new Date()
    });
  } else {
    if (isSeedAdmin && user.role !== 'admin') {
      user.role = 'admin';
    }
    user.lastLoginAt = new Date();
    await user.save();
  }

  if (user.status === 'suspended') {
    throw new ApiError(403, 'Your account is suspended');
  }

  req.currentUser = user;
  req.clerkAuth = auth;
  next();
});

export const requireRole = (...allowedRoles) =>
  asyncHandler(async (req, _res, next) => {
    if (!req.currentUser) {
      throw new ApiError(401, 'Authentication required');
    }

    if (!allowedRoles.includes(req.currentUser.role)) {
      throw new ApiError(403, 'You do not have permission to access this resource');
    }

    next();
  });

export const requireOrganizerOrAdmin = requireRole('organizer', 'admin');
export const requireAdmin = requireRole('admin');
