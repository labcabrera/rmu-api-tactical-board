import Joi from 'joi';

export const envSchema = Joi.object({
  PORT: Joi.number().port().min(1).default(3013),
  LOG_LEVEL: Joi.string().default('info'),
  RMU_MONGO_TACTICAL_BOARD_URI: Joi.string().required(),
  RMU_IAM_URI: Joi.string().uri({ allowRelative: true }).default('http://localhost/sso'),
  RMU_IAM_REALM: Joi.string().default('rmu'),
  RMU_IAM_JWK_URI: Joi.string().uri().required(),
  RMU_IAM_ISSUER_URI: Joi.string().uri().required(),
  RMU_IAM_AUDIENCE: Joi.string().required(),
  RMU_API_TACTICAL_URI: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .required(),
  // Events of other APIs (workspace spec 108): this one only consumes.
  RMU_KAFKA_BROKERS: Joi.string().required(),
  RMU_KAFKA_CLIENT_ID: Joi.string().default('rmu-api-tactical-board'),
  RMU_KAFKA_CONSUMER_GROUP_ID: Joi.string().default('rmu-api-tactical-board-consumer'),
  RMU_HTTP_TIMEOUT_MS: Joi.number().integer().min(1).default(10_000),
  RMU_CORS_ORIGINS: Joi.string().allow('').default(''),
  RMU_THROTTLE_LIMIT: Joi.number().integer().min(0).default(300),
  RMU_THROTTLE_TTL_MS: Joi.number().integer().min(1).default(60_000),
  RMU_TRUST_PROXY: Joi.string().default('loopback, linklocal, uniquelocal'),
});
