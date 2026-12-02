import express from 'express';
import * as userController from '../controllers/user.controller.js';
import { isAuthenticated } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import { createAuthLimiter } from '../middleware/authLimiter.js';
import { loginSchema, registerSchema, forgotPasswordSchema, resetPasswordSchema, mergeGithubSchema, updateUserSchema, initiateMergeGithubSchema, deleteUserSchema } from '@seed-test/shared/schemas/user.schemas.js';

const router = express.Router();

// WHY separate buckets: a flood of failed logins or resets must not lock out a signed-in user from
// changing a password or deleting the account, and the reverse must not happen either.

// Login, registration and password reset (unauthenticated, credential-guessing targets)
const authLimiter = createAuthLimiter();
// Password change and account deletion (signed-in, verify the current password or the account itself)
const passwordLimiter = createAuthLimiter();
// Merge initiate: returns a single-use merge token per call, so repeated calls are throttled separately
const mergeInitiateLimiter = createAuthLimiter();

// Authentication middleware imported from ../middleware/authenticate.ts

// --- Authentication Routes ---

/**
 * @route   POST /api/v1/auth/login
 * @desc    Logs in a user with email/password
 * @access  Public
 */
router.post('/auth/login', authLimiter, validate(loginSchema), userController.login);

/**
 * @route   POST /api/v1/users
 * @desc    Registers a new user
 * @access  Public
 */
router.post('/users', authLimiter, validate(registerSchema), userController.register);

/**
 * @route   POST /api/v1/auth/logout
 * @desc    Logs out the current user
 * @access  Private (requires session)
 */
router.post('/auth/logout', userController.logout);

// --- Password Reset Routes ---

/**
 * @route   POST /api/v1/password-resets
 * @desc    Requests a password reset email
 * @access  Public
 */
router.post('/password-resets', authLimiter, validate(forgotPasswordSchema), userController.forgotPassword);

/**
 * @route   PATCH /api/v1/password-resets
 * @desc    Resets the password using a UUID
 * @access  Public
 */
router.patch('/password-resets', authLimiter, validate(resetPasswordSchema), userController.resetPassword);

// --- GitHub OAuth Routes ---

/**
 * @route   POST /api/v1/auth/github/state
 * @desc    Issues the OAuth state (CSRF nonce) stored in the session; the frontend passes it to GitHub
 * @access  Public
 */
router.post('/auth/github/state', userController.issueGithubState);

/**
 * @route   GET /api/v1/auth/github/callback
 * @desc    GitHub OAuth callback URL (requires the state issued by POST /auth/github/state)
 * @access  Public
 */
router.get('/auth/github/callback', userController.githubCallback);

/**
 * @route   POST /api/v1/users/me/github-merges/initiation
 * @desc    Initiate GitHub merge — proves ownership of target Seed account
 * @access  Private
 */
router.post('/users/me/github-merges/initiation', mergeInitiateLimiter, isAuthenticated, validate(initiateMergeGithubSchema), userController.initiateMergeGithub);

/**
 * @route   POST /api/v1/users/me/github-merges
 * @desc    Complete GitHub merge — verifies merge-intent token and merges verified GitHub identity
 * @access  Private
 */
router.post('/users/me/github-merges', isAuthenticated, validate(mergeGithubSchema), userController.mergeGithub);

// --- User Management Routes ---

/**
 * @route   GET /api/v1/users/me
 * @desc    Get the logged-in user's data
 * @access  Private
 */
router.get('/users/me', isAuthenticated, userController.getUser);

/**
 * @route   POST /api/v1/users/me/deletion
 * @desc    Delete the logged-in user's account (POST, not DELETE: the body carries currentPassword; responds 204)
 * @access  Private
 */
router.post('/users/me/deletion', passwordLimiter, isAuthenticated, validate(deleteUserSchema), userController.deleteUser);

/**
 * @route   PATCH /api/v1/users/me
 * @desc    Change the logged-in user's password (current password required). Uses the password limiter
 *          so the current-password check cannot be brute-forced.
 * @access  Private
 */
router.patch('/users/me', passwordLimiter, isAuthenticated, validate(updateUserSchema), userController.updateUser);

export default router;