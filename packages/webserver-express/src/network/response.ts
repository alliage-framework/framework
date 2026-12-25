import { Response as NativeResponse, CookieOptions } from 'express';
import { ParamsValue, AbstractResponse } from '@alliage/webserver';

export class Response<B = string | Buffer | object> extends AbstractResponse<B> {
  declare protected nativeResponse: NativeResponse;

  constructor(nativeResponse: NativeResponse) {
    super(nativeResponse);
  }

  addAttachment(filename?: string) {
    this.nativeResponse.attachment(filename);
    return this;
  }

  setCookie(name: string, value: ParamsValue, options: CookieOptions) {
    this.nativeResponse.cookie(name, value, options);
    return this;
  }

  clearCookie(name: string, options: CookieOptions) {
    this.nativeResponse.clearCookie(name, options);
    return this;
  }

  redirect(url: string, code: number = 301) {
    this.nativeResponse.redirect(code, url);
    return this;
  }

  getNativeResponse(): NativeResponse {
    return this.nativeResponse;
  }

  protected sendBody(body: unknown) {
    this.nativeResponse.send(body);
  }
}
