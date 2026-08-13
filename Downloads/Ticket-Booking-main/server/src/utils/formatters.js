export const toPublicUser = (user) => ({
  id: user._id,
  clerkId: user.clerkId,
  email: user.email,
  name: user.name,
  imageUrl: user.imageUrl,
  role: user.role,
  status: user.status,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt
});

export const getPagination = (query) => {
  const page = Math.max(Number(query.page || 1), 1);
  const limit = Math.min(Math.max(Number(query.limit || 12), 1), 60);
  const skip = (page - 1) * limit;

  return { page, limit, skip };
};

export const cents = (amount) => Math.round(Number(amount) * 100);
