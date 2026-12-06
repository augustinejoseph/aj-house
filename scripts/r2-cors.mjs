import "../config/load-env.mjs";
const origin = new URL(process.env.AUTH_URL || "http://localhost:3006").origin;
console.log(
  JSON.stringify(
    [
      {
        AllowedOrigins: [origin],
        AllowedMethods: ["GET", "PUT", "HEAD"],
        AllowedHeaders: ["content-type", "content-length"],
        ExposeHeaders: ["ETag"],
        MaxAgeSeconds: 3600,
      },
    ],
    null,
    2,
  ),
);
