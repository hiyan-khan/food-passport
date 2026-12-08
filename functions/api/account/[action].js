import { handleAccount } from "../../../server/account.mjs";

export function onRequest({ request, env, params }) {
  return handleAccount(request, env, params.action);
}
