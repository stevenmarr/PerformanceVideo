import { createFileRoute } from "@tanstack/react-router";
import { handleReadApi } from "@/lib/read-api/handle";
import { sqlReadStore } from "@/lib/read-api/sql-store";

function respond({ request }: { request: Request }) {
  return handleReadApi(request, sqlReadStore);
}

export const Route = createFileRoute("/api/v1/$")({
  server: {
    handlers: {
      GET: respond,
      HEAD: respond,
      POST: respond,
      PUT: respond,
      PATCH: respond,
      DELETE: respond,
    },
  },
});
