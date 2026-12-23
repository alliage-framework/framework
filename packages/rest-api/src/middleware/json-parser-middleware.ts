import { REQUEST_PHASE, AbstractMiddleware, Context } from "@alliage/webserver";

import { createHttpError } from "../error.js";

// 1 MiB
export const DEFAULT_MAX_BODY_SIZE = 1024 * 1024;

/**
 * Transforms JSON string in the request body in an actual javascript object
 */
export class JSONParserMiddleware extends AbstractMiddleware {
  /**
   * @param maxBodySize Size, in bytes, above which a body is refused
   */
  constructor(private maxBodySize = DEFAULT_MAX_BODY_SIZE) {
    super();
  }

  getRequestPhase = () => REQUEST_PHASE.PRE_CONTROLLER;

  async apply(context: Context) {
    const request = context.getRequest();
    const contentType = request.getHeader("Content-Type")?.split(";")[0];
    if (contentType?.trim().toLowerCase() === "application/json") {
      const tooLarge = () =>
        createHttpError(413, { message: "Payload too large" });
      // Refused before reading anything when the client announces the size
      if (Number(request.getHeader("Content-Length")) > this.maxBodySize) {
        throw tooLarge();
      }

      const chunks: Buffer[] = [];
      let size = 0;
      const stream = request.getReadableStream();
      await new Promise((resolve, reject) => {
        stream.on("data", (chunk: Buffer) => {
          size += chunk.length;
          // The rest of a body that is too large is read but not kept
          if (size > this.maxBodySize) {
            reject(tooLarge());
          } else {
            chunks.push(chunk);
          }
        });
        stream.on("end", resolve);
        stream.on("error", reject);
      });

      try {
        const jsonObject = JSON.parse(Buffer.concat(chunks).toString());
        request.setBody(jsonObject);
      } catch (_error) {
        throw createHttpError(400, {
          message: "Invalid JSON",
        });
      }
    }
  }
}
