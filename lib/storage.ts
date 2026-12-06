import "../config/load-env.mjs";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import sharp from "sharp";
let instance: S3Client;
function client() {
  for (const key of [
    "R2_ACCOUNT_ID",
    "R2_ACCESS_KEY_ID",
    "R2_SECRET_ACCESS_KEY",
    "R2_BUCKET",
  ])
    if (!process.env[key]) throw new Error(`Missing ${key}`);
  return (instance ??= new S3Client({
    region: "auto",
    requestChecksumCalculation: "WHEN_REQUIRED",
    endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID!,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
    },
  }));
}
const bucket = () => process.env.R2_BUCKET!;
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
export async function validateImage(bytes: Uint8Array) {
  if (!bytes.length || bytes.length > MAX_PHOTO_BYTES)
    throw new Error("Photo must be below 2 MB");
  const image = sharp(bytes, {
    limitInputPixels: 1600 * 1600,
    failOn: "warning",
  });
  const meta = await image.metadata();
  if (
    meta.format !== "jpeg" ||
    !meta.width ||
    !meta.height ||
    Math.max(meta.width, meta.height) > 1600
  )
    throw new Error("Only compressed JPEG photos up to 1600px are accepted");
  return image.rotate().jpeg({ quality: 82 }).toBuffer();
}
export const storage = {
  upload: (key: string, size: number) =>
    getSignedUrl(
      client(),
      new PutObjectCommand({
        Bucket: bucket(),
        Key: key,
        ContentType: "image/jpeg",
        ContentLength: size,
      }),
      { expiresIn: 300 },
    ),
  read: (key: string) =>
    getSignedUrl(
      client(),
      new GetObjectCommand({
        Bucket: bucket(),
        Key: key,
        ResponseCacheControl: "private, no-store",
      }),
      { expiresIn: 300 },
    ),
  async validated(key: string, size: number) {
    const object = await client().send(
      new GetObjectCommand({ Bucket: bucket(), Key: key }),
    );
    if (
      object.ContentType !== "image/jpeg" ||
      object.ContentLength !== size ||
      size > MAX_PHOTO_BYTES
    )
      throw new Error(
        "Uploaded photo does not match its declared size or type",
      );
    if (!object.Body) throw new Error("Photo is missing");
    return validateImage(await object.Body.transformToByteArray());
  },
  put: (key: string, bytes: Uint8Array) =>
    client().send(
      new PutObjectCommand({
        Bucket: bucket(),
        Key: key,
        ContentType: "image/jpeg",
        Body: bytes,
      }),
    ),
  remove: (key: string) =>
    client().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key })),
};
