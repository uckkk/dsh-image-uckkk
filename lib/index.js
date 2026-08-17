// dsh-image-uckkk — 图片处理（DeepSeek Harness）。
// 图片信息查询、缩放、格式转换。基于内置 ffmpeg 二进制（跨平台）。纯 Node。
import { defineTool } from "@deepseek-ai/dsh-tools";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import ffmpegInstaller from "@ffmpeg-installer/ffmpeg";

const name = "图片处理";
const inject = ["tools"];

const ffmpegPath = ffmpegInstaller.path;
const execFileAsync = promisify(execFile);

async function probe(file) {
  try {
    await execFileAsync(ffmpegPath, ["-i", file]);
  } catch (e) {
    const stderr = e.stderr || "";
    const stream = /Stream #0:0[^\n]*?(\d{2,5})x(\d{2,5})/.exec(stderr);
    const fmt = /Input #0,\s*(\w+)/.exec(stderr);
    const format = fmt ? fmt[1].replace(/_pipe$/, "") : "unknown";
    if (stream) return { width: Number(stream[1]), height: Number(stream[2]), format };
  }
  return null;
}

async function apply(ctx, _config) {
  ctx.tools.register(defineTool({
    name: "image_info",
    description:
      "读取图片的尺寸（宽×高）与格式。`file` 传图片路径（png/jpg/webp 等）。",
    parameters: {
      file: { type: "string", required: true, description: "图片文件路径。" },
    },
    output: {
      schema: {
        type: "object", additionalProperties: false,
        properties: {
          width: { type: "integer", required: true },
          height: { type: "integer", required: true },
          format: { type: "string", required: true },
        },
      },
      render: (_args, value) => [{ type: "text", text: `${value.width}×${value.height}（${value.format}）` }],
    },
    execute: async (args) => {
      const info = await probe(args.file);
      if (!info) throw new Error(`无法读取图片：${args.file}`);
      return info;
    },
  }));

  ctx.tools.register(defineTool({
    name: "resize_image",
    description:
      "缩放图片并输出为新文件（可同时转格式）。`file` 传源图；`width`/`height` 至少给一个（只给一个则等比缩放，用 -1 占位）；`outFile` 传输出路径（扩展名决定格式，如 .jpg/.png/.webp）；`quality` 可选（jpg/webp 质量 1-100）。用于生成缩略图/压缩图片。",
    parameters: {
      file: { type: "string", required: true, description: "源图片路径。" },
      width: { type: "integer", description: "目标宽度（可只给宽）。" },
      height: { type: "integer", description: "目标高度（可只给高）。" },
      outFile: { type: "string", required: true, description: "输出文件路径（扩展名决定格式）。" },
      quality: { type: "integer", description: "jpg/webp 质量（1-100），默认 90。" },
    },
    output: {
      schema: {
        type: "object", additionalProperties: false,
        properties: {
          outFile: { type: "string", required: true },
          width: { type: "integer", required: true },
          height: { type: "integer", required: true },
        },
      },
      render: (_args, value) => [{ type: "text", text: `已生成 ${value.outFile}（${value.width}×${value.height}）` }],
    },
    execute: async (args) => {
      const w = args.width ?? -1;
      const h = args.height ?? -1;
      if (w === -1 && h === -1) throw new Error("width/height 至少给一个");
      const q = args.quality ?? 90;
      const isJpgWebp = /\.(jpe?g|webp)$/i.test(args.outFile);
      const scale = `scale=${w}:${h}`;
      const extra = isJpgWebp ? ["-q:v", String(q)] : [];
      try {
        await execFileAsync(ffmpegPath, ["-y", "-i", args.file, "-vf", scale, ...extra, args.outFile]);
      } catch (e) {
        throw new Error(`缩放失败：${(e.stderr || e.message || "").toString().slice(0, 300)}`);
      }
      const info = await probe(args.outFile);
      return { outFile: args.outFile, width: info?.width ?? w, height: info?.height ?? h };
    },
  }));
}

export { apply, inject, name };
