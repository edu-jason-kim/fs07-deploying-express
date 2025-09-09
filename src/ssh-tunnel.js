import { NodeSSH } from "node-ssh";
import fs from "fs";
import net from "net";

const ssh = new NodeSSH();

export async function createSSHTunnel() {
  const privateKey = fs.readFileSync(
    "/Users/jason/Desktop/fs-07/lecture/deploying-express-main/photo-diary.pem",
    "utf-8"
  );

  // Express 앱이 db 접근을 위한 ec2로 ssh 접속
  await ssh.connect({
    host: "3.35.16.103",
    port: 22,
    privateKey,
    username: "ec2-user",
    tryKeyboard: true,
  });

  const localPort = 5432;

  const remoteHost =
    "photo-diary-ssh-tunneling.c7moak2oa5pd.ap-northeast-2.rds.amazonaws.com";
  const remotePort = 5432;

  const server = net.createServer((sock) => {
    ssh
      .forwardOut(
        sock.remoteAddress || "",
        sock.remotePort || 0,
        remoteHost,
        remotePort
      )
      .then((stream) => {
        sock.pipe(stream).pipe(sock);
      })
      .catch((err) => {
        console.error("Forward Error: ", err);
        sock.end();
      });
  });

  server.listen(localPort, "127.0.0.1");

  console.log(`SSH tunnel established: localhost:${localPort} -> ${remoteHost}:${remotePort}`);
}

export async function closeTunnel() {
  if (ssh.isConnected()) {
    ssh.dispose();
    console.log("SSH tunnel closed");
  }
}