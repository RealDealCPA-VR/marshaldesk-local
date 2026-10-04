// Object storage on any S3-compatible server (MinIO in the local stack).
// Two clients: one talks to storage on the internal network, the other only signs
// URLs for the public origin the browser sees. Signing is offline, so the public
// client never needs to reach storage itself.
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3"
import { getSignedUrl } from "@aws-sdk/s3-request-presigner"

export const BUCKETS = {
  uploads: process.env.STORAGE_BUCKET_UPLOADS ?? "uploads",
  avatars: process.env.STORAGE_BUCKET_AVATARS ?? "profile-images",
} as const

function credentials() {
  return {
    accessKeyId: process.env.STORAGE_ACCESS_KEY ?? "marshaldesk",
    secretAccessKey: process.env.STORAGE_SECRET_KEY ?? "marshaldesk-storage-secret",
  }
}

let internal: S3Client | undefined
let signer: S3Client | undefined

export function storageClient() {
  internal ??= new S3Client({
    endpoint: process.env.STORAGE_ENDPOINT ?? "http://localhost:9000",
    region: process.env.STORAGE_REGION ?? "us-east-1",
    forcePathStyle: true,
    credentials: credentials(),
  })
  return internal
}

/** The base URL a browser uses for storage. Behind Caddy this is the app origin itself. */
export function storagePublicUrl() {
  return (
    process.env.STORAGE_PUBLIC_URL ||
    process.env.PUBLIC_URL ||
    "http://localhost:8080"
  ).replace(/\/$/, "")
}

function signerClient() {
  signer ??= new S3Client({
    endpoint: storagePublicUrl(),
    region: process.env.STORAGE_REGION ?? "us-east-1",
    forcePathStyle: true,
    credentials: credentials(),
  })
  return signer
}

export async function presignPut(args: {
  bucket: string
  key: string
  contentType: string
  expiresIn?: number
}) {
  const url = await getSignedUrl(
    signerClient(),
    new PutObjectCommand({ Bucket: args.bucket, Key: args.key, ContentType: args.contentType }),
    { expiresIn: args.expiresIn ?? 300, signableHeaders: new Set(["content-type"]) },
  )
  return { url, headers: { "content-type": args.contentType } }
}

export function publicObjectUrl(bucket: string, key: string) {
  return `${storagePublicUrl()}/${bucket}/${key.split("/").map(encodeURIComponent).join("/")}`
}

export async function headObject(bucket: string, key: string) {
  try {
    const out = await storageClient().send(new HeadObjectCommand({ Bucket: bucket, Key: key }))
    return { size: out.ContentLength ?? 0, contentType: out.ContentType ?? "" }
  } catch (err) {
    const status = (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode
    if (status === 404 || (err as Error).name === "NotFound") return null
    throw err
  }
}

export async function getObjectBytes(bucket: string, key: string): Promise<Uint8Array> {
  const out = await storageClient().send(new GetObjectCommand({ Bucket: bucket, Key: key }))
  if (!out.Body) throw new Error(`Object ${bucket}/${key} has no body`)
  return out.Body.transformToByteArray()
}

export async function deleteObject(bucket: string, key: string) {
  await storageClient().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
}
