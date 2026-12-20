import QRCode from "qrcode";
import { getAdmin } from "@/lib/auth";
import { createSessionClient } from "@/lib/supabase/server";
import { isUuid, verificationUrl } from "@/lib/clients";
import { slugify } from "@/lib/format";
import { shortDisplayName } from "@/lib/names";

/** Download do QR Code em PNG. Exige sessão de administrador. */
export async function GET(_request: Request, ctx: RouteContext<"/admin/clientes/[id]/qrcode">) {
  const admin = await getAdmin();
  if (!admin) {
    return new Response("Acesso não autorizado.", { status: 401 });
  }

  const { id } = await ctx.params;
  if (!isUuid(id)) return new Response("Cliente não encontrado.", { status: 404 });

  const supabase = await createSessionClient();
  const { data } = await supabase
    .from("clients")
    .select("full_name, verification_token")
    .eq("id", id)
    .maybeSingle();
  if (!data) return new Response("Cliente não encontrado.", { status: 404 });

  const png = await QRCode.toBuffer(verificationUrl(data.verification_token as string), {
    type: "png",
    width: 1024,
    margin: 3,
    errorCorrectionLevel: "M",
    color: { dark: "#0A332A", light: "#FFFFFF" },
  });

  const name = slugify(shortDisplayName(data.full_name as string)) || "cliente";
  return new Response(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Content-Disposition": `attachment; filename="qrcode-paulus-club-${name}.png"`,
      "Cache-Control": "private, no-store",
    },
  });
}
