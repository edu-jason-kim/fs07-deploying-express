import express from "express";
import { PrismaClient } from "@prisma/client";
import multer from "multer";
import multerS3 from "multer-s3";
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import dotenv from "dotenv";
import { createSSHTunnel, closeTunnel } from "./ssh-tunnel.js";

dotenv.config();

const AWS_REGION = process.env.AWS_REGION;
const AWS_ACCESS_KEY_ID = process.env.AWS_ACCESS_KEY_ID;
const AWS_SECRET_ACCESS_KEY = process.env.AWS_SECRET_ACCESS_KEY;
const AWS_S3_BUCKET_NAME = process.env.AWS_S3_BUCKET_NAME;

const app = express();

let prisma;

createSSHTunnel().then(() => {
  prisma = new PrismaClient();
});

// S3로 접근하기 위한 클라이언트에 권한 세팅
const s3 = new S3Client({
  region: AWS_REGION,
  credentials: {
    accessKeyId: AWS_ACCESS_KEY_ID,
    secretAccessKey: AWS_SECRET_ACCESS_KEY,
  },
});

const upload = multer({
  storage: multerS3({
    s3,
    bucket: AWS_S3_BUCKET_NAME,
    // 파일이 업로드 될때 실행되어, cb의 인자로 객체의 키를 결정
    key: function (req, file, cb) {
      cb(null, `${Date.now().toString()}_${file.originalname}`);
    },
  }),
});

app
  .route("/")
  .get(async (req, res) => {
    const diaryEntries = await prisma.diaryEntry.findMany();

    const entriesWithPresignedUrl = await Promise.all(
      diaryEntries.map(async (entry) => {
        const key = entry.photoUrl.split("/").pop();

        // S3 객체에 접근할 수 있게 하는 커맨드 (기본적으로 객체는 비공개라서 접근 불가)
        const command = new GetObjectCommand({
          Bucket: AWS_S3_BUCKET_NAME,
          Key: key,
        });

        // 위 커맨드를 수행할 수 있는 300초의 유효기간을 가진 url 생성
        const presignedUrl = await getSignedUrl(s3, command, {
          expiresIn: 300,
        });

        return { ...entry, photoUrl: presignedUrl };
      })
    );

    return res.status(200).json(entriesWithPresignedUrl);
  })
  .post(upload.single("photo"), async (req, res) => {
    const { date, content } = req.body;

    const diaryEntry = await prisma.diaryEntry.create({
      data: {
        date: new Date(date),
        content,
        // req.file 객체를 로깅하여 location 정보 확인
        photoUrl: req.file.location,
      },
    });

    return res.json(diaryEntry);
  });

app.listen(3000, () => {
  console.log("Server is listening on port 3000");
});

process.on("SIGTERM", async () => {
  console.log("SIGTERM signal received: closing HTTP server");
  server.close();
  await prisma.$disconnect();
  await closeTunnel();
  process.exit(0);
});

process.on("SIGINT", async () => {
  console.log("SIGINT signal received: closing HTTP server");
  server.close();
  await prisma.$disconnect();
  await closeTunnel();
  process.exit(0);
});
