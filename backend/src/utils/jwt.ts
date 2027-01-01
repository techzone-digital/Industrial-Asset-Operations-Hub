import { UserRole } from '@prisma/client';
import jwt, { SignOptions } from 'jsonwebtoken';
import { AuthenticatedUser } from '../types/express';

const getJwtSecret = (): string => {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim().length < 32) {
    throw new Error('JWT_SECRET must be configured and at least 32 characters long');
  }
  return secret;
};

const getJwtExpiresIn = (): SignOptions['expiresIn'] => {
  return (process.env.JWT_EXPIRES_IN || '1d') as SignOptions['expiresIn'];
};

const isValidUserRole = (role: unknown): role is UserRole => {
  return role === UserRole.ADMIN || role === UserRole.OPERATOR;
};

export const signAccessToken = (payload: AuthenticatedUser): string => {
  const secret = getJwtSecret();
  return jwt.sign(payload, secret, {
    expiresIn: getJwtExpiresIn(),
  });
};

export const verifyAccessToken = (token: string): AuthenticatedUser => {
  const secret = getJwtSecret();
  const decoded = jwt.verify(token, secret);

  if (
    typeof decoded !== 'object' ||
    decoded === null ||
    typeof decoded.userId !== 'string' ||
    decoded.userId.length === 0 ||
    typeof decoded.organizationId !== 'string' ||
    decoded.organizationId.length === 0 ||
    !isValidUserRole(decoded.role)
  ) {
    throw new Error('Invalid token payload');
  }

  return {
    userId: decoded.userId,
    organizationId: decoded.organizationId,
    role: decoded.role,
  };
};

