// Creates the buckets, makes the avatar bucket public-read, and registers the
// storage trigger: object created in `uploads` under `workspaces/` -> POST /storage-trigger.
import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutBucketNotificationConfigurationCommand,
  PutBucketPolicyCommand,
} from "@aws-sdk/client-s3"
import { BUCKETS, storageClient } from "@marshaldesk/shared/storage"

async function ensureBucket(name: string) {
  const s3 = storageClient()
  try {
    await s3.send(new HeadBucketCommand({ Bucket: name }))
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket: name }))
    console.log(`[storage] created bucket ${name}`)
  }
}

export async function initStorage() {
  const s3 = storageClient()
  await ensureBucket(BUCKETS.uploads)
  await ensureBucket(BUCKETS.avatars)

  await s3.send(
    new PutBucketPolicyCommand({
      Bucket: BUCKETS.avatars,
      Policy: JSON.stringify({
        Version: "2012-10-17",
        Statement: [
          {
            Effect: "Allow",
            Principal: { AWS: ["*"] },
            Action: ["s3:GetObject"],
            Resource: [`arn:aws:s3:::${BUCKETS.avatars}/*`],
          },
        ],
      }),
    }),
  )

  const arn = process.env.STORAGE_TRIGGER_ARN ?? "arn:minio:sqs::JOBS:webhook"
  if (arn !== "off") {
    await s3.send(
      new PutBucketNotificationConfigurationCommand({
        Bucket: BUCKETS.uploads,
        NotificationConfiguration: {
          QueueConfigurations: [
            {
              QueueArn: arn,
              Events: ["s3:ObjectCreated:*"],
              Filter: { Key: { FilterRules: [{ Name: "prefix", Value: "workspaces/" }] } },
            },
          ],
        },
      }),
    )
  }
  console.log(
    `[storage] ready: ${BUCKETS.uploads} (private, trigger ${arn}), ${BUCKETS.avatars} (public-read)`,
  )
}

export async function initStorageWithRetry(attempts = 30) {
  for (let i = 1; i <= attempts; i++) {
    try {
      await initStorage()
      return
    } catch (err) {
      console.warn(`[storage] init attempt ${i} failed: ${(err as Error).message}`)
      await new Promise((r) => setTimeout(r, 2000))
    }
  }
  throw new Error("Storage init failed")
}
