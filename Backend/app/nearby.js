import { z } from "zod";
import { Need, Gig } from "./db.js";
import { role } from "./auth.js";
import { track } from "./assess.js";

export const position = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export const point = ({ lat, lng }) => ({
  type: "Point",
  coordinates: [lng, lat],
});
const search = position.extend({
  radiusMeters: z.int().min(100).max(10000).default(2500),
  includeGoogle: z.boolean().default(false),
  category: z
    .enum(["cafe", "restaurant", "gym", "clothing_store", "bakery"])
    .default("cafe"),
});
export async function publicPlaces(input, key, request = fetch) {
  if (!input.includeGoogle) return { status: "off", places: [] };
  if (!key) return { status: "not_configured", places: [] };
  try {
    const result = await request(
      "https://places.googleapis.com/v1/places:searchNearby",
      {
        method: "POST",
        signal: AbortSignal.timeout(4500),
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": key,
          "X-Goog-FieldMask":
            "places.displayName,places.googleMapsUri,places.websiteUri,places.attributions",
        },
        body: JSON.stringify({
          includedTypes: [input.category],
          maxResultCount: 8,
          rankPreference: "DISTANCE",
          locationRestriction: {
            circle: {
              center: { latitude: input.lat, longitude: input.lng },
              radius: input.radiusMeters,
            },
          },
        }),
      },
    );
    if (!result.ok) throw Error("Places unavailable");
    const data = await result.json();
    return {
      status: "ok",
      attribution: "Google Maps",
      places: (data.places ?? []).map((p) => ({
        name: p.displayName?.text,
        mapsUrl: p.googleMapsUri,
        attributions: p.attributions ?? [],
        websiteListed: Boolean(p.websiteUri),
        canPitch: false,
        confirmedNeed: false,
      })),
    };
  } catch {
    return { status: "unavailable", places: [] };
  }
}
export function nearby(api, limit) {
  api.post(
    "/radar/nearby",
    role("student"),
    limit(10, { keyGenerator: (req) => req.user.id }),
    async (req, res) => {
      const input = search.parse(req.body);
      const skills = [
        ...new Set(req.user.skills.map((s) => track(s)?.skill).filter(Boolean)),
      ];
      const [needs, external] = await Promise.all([
        Need.aggregate([
          {
            $geoNear: {
              near: point(input),
              key: "location",
              spherical: true,
              maxDistance: input.radiusMeters,
              distanceField: "meters",
              query: { active: true, skill: { $in: skills } },
            },
          },
          { $limit: 20 },
          {
            $project: {
              company: 1,
              area: 1,
              skill: 1,
              observation: 1,
              meters: 1,
            },
          },
        ]),
        publicPlaces(input, process.env.GOOGLE_PLACES_API_KEY),
      ]);
      const existing = await Gig.find({
        proposer: req.user.id,
        need: { $in: needs.map((n) => String(n._id)) },
      })
        .select("need stage")
        .lean();
      const opportunities = needs.map(({ meters, ...n }) => {
        const pitch = existing.find((g) => g.need === String(n._id));
        return {
          ...n,
          distanceMeters: Math.round(meters / 50) * 50,
          suggestedOffer: track(n.skill).offer,
          canPitch: !pitch,
          pitch,
        };
      });
      res.json({ opportunities, external });
    },
  );
}
