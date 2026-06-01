export const env = {
  port: Number(process.env.PORT ?? 3002),
  allowedOrigins: (
    process.env.BACKEND_ALLOWED_ORIGINS ??
    "http://localhost:3001,http://127.0.0.1:3001"
  )
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
};
