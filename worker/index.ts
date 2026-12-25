import { handleApi, type Env } from "./api";

// 画面は out/ のファイルから直接配信される。ここに来るのは /api だけ。
export default {
  fetch: (request: Request, env: Env) => handleApi(request, env),
};
