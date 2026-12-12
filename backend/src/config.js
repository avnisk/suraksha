import 'dotenv/config';

const requiredInProduction = ['DATABASE_URL', 'JWT_SECRET'];
if (process.env.NODE_ENV === 'production') {
  for (const key of requiredInProduction) {
    if (!process.env[key]) throw new Error(`${key} must be configured in production`);
  }
  if ((process.env.JWT_SECRET || '').length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
  if (process.env.OTP_DEV_MODE === 'true') throw new Error('OTP_DEV_MODE must be disabled in production');
}

export const config = {
  env: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 8080),
  jwtSecret: process.env.JWT_SECRET || 'local-development-secret-change-before-deploy-32chars',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  otpTtlSeconds: Number(process.env.OTP_TTL_SECONDS || 300),
  otpMaxAttempts: Number(process.env.OTP_MAX_ATTEMPTS || 5),
  otpDevMode: process.env.OTP_DEV_MODE === 'true',
  otpDevFixedCode: process.env.OTP_DEV_FIXED_CODE || '123456',
  trackingTtlHours: Number(process.env.TRACKING_TOKEN_TTL_HOURS || 12),
  trackingBaseUrl: process.env.TRACKING_BASE_URL || 'http://localhost:8080/track',
  decayHalfLifeDays: Number(process.env.REPORT_DECAY_HALF_LIFE_DAYS || 30),
  reportMinCount: Number(process.env.REPORT_MIN_AGGREGATION_COUNT || 2),
  tripDeviationMeters: Number(process.env.TRIP_DEFAULT_DEVIATION_METERS || 300),
  tripDeviationSeconds: Number(process.env.TRIP_DEFAULT_DEVIATION_SECONDS || 60),
  tripStopSeconds: Number(process.env.TRIP_DEFAULT_STOP_SECONDS || 300),
  tripCheckInTimeoutSeconds: Number(process.env.TRIP_CHECKIN_TIMEOUT_SECONDS || 60),
  corsOrigin: process.env.CORS_ORIGIN || '*'
};
