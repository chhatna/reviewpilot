import "fastify";

declare module "fastify" {
  interface FastifyRequest {
    /** Raw request body, preserved for webhook signature verification. */
    rawBody?: Buffer;
  }
}
