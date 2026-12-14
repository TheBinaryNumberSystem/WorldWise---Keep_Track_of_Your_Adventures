import type { Config, Context } from "@netlify/functions";
import { neon } from "@neondatabase/serverless";

interface CityRow {
  id: number;
  city_name: string;
  country: string;
  emoji: string;
  date: Date | string;
  notes: string;
  lat: number;
  lng: number;
}

function formatCity(row: CityRow) {
  return {
    id: Number(row.id),
    cityName: row.city_name,
    country: row.country,
    emoji: row.emoji,
    date:
      row.date instanceof Date
        ? row.date.toISOString()
        : new Date(row.date).toISOString(),
    notes: row.notes ?? "",
    position: {
      lat: Number(row.lat),
      lng: Number(row.lng),
    },
  };
}

function getSqlClient() {
  const databaseUrl =
    Netlify.env.get("DATABASE_URL") ?? process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL environment variable is not configured");
  }
  return neon(databaseUrl);
}

export default async (req: Request, context: Context) => {
  try {
    const sql = getSqlClient();
    const idParam = context.params?.id;
    const cityId = idParam !== undefined ? Number(idParam) : null;

    if (idParam !== undefined && (!Number.isInteger(cityId) || cityId <= 0)) {
      return Response.json({ error: "Invalid city id" }, { status: 400 });
    }

    if (req.method === "GET") {
      if (cityId !== null) {
        const rows = (await sql`
          SELECT id, city_name, country, emoji, date, notes, lat, lng
          FROM cities
          WHERE id = ${cityId}
        `) as CityRow[];

        if (rows.length === 0) {
          return Response.json({ error: "City not found" }, { status: 404 });
        }
        return Response.json(formatCity(rows[0]));
      }

      const rows = (await sql`
        SELECT id, city_name, country, emoji, date, notes, lat, lng
        FROM cities
        ORDER BY id ASC
      `) as CityRow[];

      return Response.json(rows.map(formatCity));
    }

    if (req.method === "POST") {
      if (cityId !== null) {
        return Response.json({ error: "Method not allowed" }, { status: 405 });
      }

      const body = await req.json();
      const cityName =
        typeof body?.cityName === "string" ? body.cityName.trim() : "";
      const country =
        typeof body?.country === "string" ? body.country.trim() : "";
      const emoji = typeof body?.emoji === "string" ? body.emoji.trim() : "";
      const notes = typeof body?.notes === "string" ? body.notes : "";
      const dateValue = body?.date ? new Date(body.date) : new Date();
      const lat = Number(body?.position?.lat);
      const lng = Number(body?.position?.lng);

      if (
        !cityName ||
        !country ||
        !emoji ||
        Number.isNaN(dateValue.getTime()) ||
        !Number.isFinite(lat) ||
        !Number.isFinite(lng)
      ) {
        return Response.json(
          { error: "Missing or invalid city payload" },
          { status: 400 }
        );
      }

      const rows = (await sql`
        INSERT INTO cities (city_name, country, emoji, date, notes, lat, lng)
        VALUES (${cityName}, ${country}, ${emoji}, ${dateValue.toISOString()}, ${notes}, ${lat}, ${lng})
        RETURNING id, city_name, country, emoji, date, notes, lat, lng
      `) as CityRow[];

      return Response.json(formatCity(rows[0]), { status: 201 });
    }

    if (req.method === "DELETE") {
      if (cityId === null) {
        return Response.json({ error: "City id is required" }, { status: 400 });
      }

      const rows = (await sql`
        DELETE FROM cities
        WHERE id = ${cityId}
        RETURNING id
      `) as { id: number }[];

      if (rows.length === 0) {
        return Response.json({ error: "City not found" }, { status: 404 });
      }
      return Response.json({ deletedId: Number(rows[0].id) });
    }

    return Response.json({ error: "Method not allowed" }, { status: 405 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Internal server error";
    return Response.json({ error: message }, { status: 500 });
  }
};

export const config: Config = {
  path: ["/api/cities", "/api/cities/:id"],
  method: ["GET", "POST", "DELETE"],
};
