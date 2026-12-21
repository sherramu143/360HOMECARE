import type { DbClient } from '../../config/database.js';
import type { LocalBusiness, MarketplaceProduct } from '../businesses/businesses.repository.js';
import type { ShowcasePost } from '../showcase/showcase.repository.js';

export interface LocationSuggestion {
  label: string;
  subLabel: string;
  lat: number;
  lon: number;
}

export interface NearbyTechnician {
  id: string;
  name: string;
  phone: string;
  specialty: string[];
  area: string;
  distanceKm: number;
  rating: number;
  jobsCompleted: number;
  experienceYears: number;
  verified: boolean;
  responseMins: number;
  warrantyDays: number;
  badge: string;
  photoUri: string;
}

export interface NearbyDiscoveryResult {
  query: {
    area: string | null;
    lat: number | null;
    lon: number | null;
    radiusKm: number;
  };
  businesses: LocalBusiness[];
  products: MarketplaceProduct[];
  technicians: NearbyTechnician[];
  showcasePosts: ShowcasePost[];
}

const HYDERABAD_FALLBACK_AREAS: LocationSuggestion[] = [
  { label: 'KPHB Phase 1, Kukatpally, Hyderabad', subLabel: 'Telangana 500072', lat: 17.4875, lon: 78.3953 },
  { label: 'KPHB Phase 3, Kukatpally, Hyderabad', subLabel: 'Telangana 500072', lat: 17.4926, lon: 78.3911 },
  { label: 'KPHB Phase 6, Kukatpally, Hyderabad', subLabel: 'Telangana 500085', lat: 17.4981, lon: 78.3879 },
  { label: 'Kukatpally Housing Board, Hyderabad', subLabel: 'Telangana 500072', lat: 17.4948, lon: 78.3996 },
  { label: 'Kukatpally Y-Junction, Hyderabad', subLabel: 'Telangana 500072', lat: 17.4849, lon: 78.4138 },
  { label: 'Nizampet Cross Road, Hyderabad', subLabel: 'Telangana 500090', lat: 17.5062, lon: 78.3886 },
  { label: 'Miyapur & Allwyn Colony, Hyderabad', subLabel: 'Telangana 500049', lat: 17.4968, lon: 78.3614 },
  { label: 'JNTU Road, Kukatpally, Hyderabad', subLabel: 'Telangana 500085', lat: 17.4933, lon: 78.3914 },
  { label: 'Pragathi Nagar, Kukatpally, Hyderabad', subLabel: 'Telangana 500090', lat: 17.5152, lon: 78.3982 },
  { label: 'Madhapur, HITEC City, Hyderabad', subLabel: 'Telangana 500081', lat: 17.4486, lon: 78.3908 },
];

const ZONE_COORDS: { keywords: string[]; lat: number; lon: number }[] = [
  { keywords: ['kphb phase 1', 'phase 1'], lat: 17.4875, lon: 78.3953 },
  { keywords: ['kphb phase 3', 'phase 3'], lat: 17.4926, lon: 78.3911 },
  { keywords: ['kphb phase 6', 'phase 6'], lat: 17.4981, lon: 78.3879 },
  { keywords: ['kphb', 'kukatpally housing board'], lat: 17.4926, lon: 78.3911 },
  { keywords: ['y-junction'], lat: 17.4849, lon: 78.4138 },
  { keywords: ['jntu'], lat: 17.4933, lon: 78.3914 },
  { keywords: ['pragathi nagar'], lat: 17.5152, lon: 78.3982 },
  { keywords: ['nizampet'], lat: 17.5062, lon: 78.3886 },
  { keywords: ['miyapur', 'allwyn'], lat: 17.4968, lon: 78.3614 },
  { keywords: ['madhapur', 'hitec'], lat: 17.4486, lon: 78.3908 },
  { keywords: ['kukatpally'], lat: 17.4948, lon: 78.3996 },
];

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Number((2 * earthRadiusKm * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2));
}

function resolveZoneCoords(areaText?: string | null): { lat: number; lon: number } | null {
  if (!areaText) return null;
  const lower = areaText.toLowerCase();
  for (const zone of ZONE_COORDS) {
    if (zone.keywords.some((kw) => lower.includes(kw))) {
      return { lat: zone.lat, lon: zone.lon };
    }
  }
  return null;
}

function matchesArea(itemArea: string, queryArea: string): boolean {
  const itemLower = itemArea.trim().toLowerCase();
  const queryLower = queryArea.trim().toLowerCase();
  if (!queryLower) return true;
  if (itemLower.includes(queryLower) || queryLower.includes(itemLower)) return true;
  const primaryQuerySegment = queryLower.split(',')[0].trim();
  if (primaryQuerySegment.length >= 3 && itemLower.includes(primaryQuerySegment)) return true;
  const firstWord = primaryQuerySegment.split(/[\s-]+/)[0];
  return firstWord.length >= 4 && itemLower.includes(firstWord);
}

function parseJsonStringArray(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export class LocationsService {
  constructor(private readonly db?: DbClient) {}

  async search(query: string): Promise<LocationSuggestion[]> {
    const q = query.trim();
    if (q.length < 2) {
      return HYDERABAD_FALLBACK_AREAS.slice(0, 6);
    }

    const fallback = HYDERABAD_FALLBACK_AREAS.filter((loc) =>
      loc.label.toLowerCase().includes(q.toLowerCase())
    );

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=in&limit=6&q=${encodeURIComponent(q)}`;
      const upstream = await fetch(url, {
        headers: { 'User-Agent': 'Nearby360-App/1.0' },
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (upstream.ok) {
        const items = (await upstream.json()) as {
          display_name: string;
          lat: string;
          lon: string;
        }[];
        const mapped = items.map((item) => {
          const parts = item.display_name.split(',').map((s) => s.trim());
          return {
            label: parts.slice(0, 3).join(', '),
            subLabel: parts.slice(3, 5).join(', ') || 'India',
            lat: Number(item.lat),
            lon: Number(item.lon),
          };
        });
        if (mapped.length > 0) return mapped;
      }
    } catch {
      // Offline / timeout -> fallback seamlessly
    }

    return fallback.length > 0 ? fallback : HYDERABAD_FALLBACK_AREAS.slice(0, 5);
  }

  async reverseGeocode(lat: number, lon: number): Promise<{ label: string; lat: number; lon: number }> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}`;
      const upstream = await fetch(url, {
        headers: { 'User-Agent': 'Nearby360-App/1.0' },
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (upstream.ok) {
        const data = (await upstream.json()) as {
          address?: {
            suburb?: string;
            neighbourhood?: string;
            road?: string;
            city?: string;
            town?: string;
            state_district?: string;
            postcode?: string;
          };
        };
        const addr = data.address;
        if (addr) {
          const area =
            addr.neighbourhood ||
            addr.suburb ||
            addr.road ||
            addr.city ||
            addr.town ||
            'KPHB Phase 3';
          const city = addr.city || addr.town || addr.state_district || 'Hyderabad';
          const label = `${area}, ${city}${addr.postcode ? ` ${addr.postcode}` : ''}`;
          return { label, lat, lon };
        }
      }
    } catch {
      // Offline fallback to nearest KPHB zone
    }

    return {
      label: 'KPHB Phase 3, Kukatpally, Hyderabad',
      lat,
      lon,
    };
  }

  async findNearby(params: {
    area?: string;
    lat?: number;
    lon?: number;
    radiusKm?: number;
  }): Promise<NearbyDiscoveryResult> {
    const cleanArea = params.area?.trim() || null;
    const hasExplicitCoords =
      typeof params.lat === 'number' &&
      !Number.isNaN(params.lat) &&
      typeof params.lon === 'number' &&
      !Number.isNaN(params.lon);
    const radiusKm =
      typeof params.radiusKm === 'number' && !Number.isNaN(params.radiusKm) && params.radiusKm > 0
        ? params.radiusKm
        : 10;

    const queryCoords = hasExplicitCoords
      ? { lat: params.lat!, lon: params.lon! }
      : resolveZoneCoords(cleanArea);

    if (!this.db) {
      return {
        query: {
          area: cleanArea,
          lat: queryCoords?.lat ?? null,
          lon: queryCoords?.lon ?? null,
          radiusKm,
        },
        businesses: [],
        products: [],
        technicians: [],
        showcasePosts: [],
      };
    }

    const [bizRes, prodRes, techRes, showcaseRes] = await Promise.all([
      this.db.query(
        "SELECT * FROM businesses WHERE kyc_status = 'approved' OR verified = TRUE ORDER BY distance_km ASC"
      ),
      this.db.query('SELECT * FROM products ORDER BY id ASC'),
      this.db.query("SELECT * FROM technicians WHERE kyc_status = 'approved' ORDER BY distance_km ASC"),
      this.db.query(
        'SELECT *, FLOOR(EXTRACT(EPOCH FROM created_at) * 1000) AS created_at_ms FROM showcase_posts ORDER BY created_at DESC'
      ),
    ]);

    const computeDistance = (itemArea: string, dbDistanceKm: number): number => {
      if (queryCoords) {
        const zone = resolveZoneCoords(itemArea);
        if (zone) {
          return haversineKm(queryCoords.lat, queryCoords.lon, zone.lat, zone.lon);
        }
      }
      return Number(dbDistanceKm);
    };

    const allBusinesses: LocalBusiness[] = bizRes.rows.map((b) => {
      const areaStr = String(b.area);
      return {
        id: String(b.id),
        name: String(b.name),
        category: String(b.category),
        area: areaStr,
        distanceKm: computeDistance(areaStr, Number(b.distance_km)),
        rating: Number(b.rating),
        reviewsCount: Number(b.reviews_count),
        openHours: String(b.open_hours),
        phone: String(b.phone),
        verified: Boolean(b.verified),
      };
    });

    const filterByLocation = (itemArea: string, distanceKm: number): boolean => {
      if (cleanArea && matchesArea(itemArea, cleanArea)) {
        return distanceKm <= radiusKm;
      }
      if (queryCoords) {
        return distanceKm <= radiusKm;
      }
      return cleanArea ? matchesArea(itemArea, cleanArea) : distanceKm <= radiusKm;
    };

    const businesses = allBusinesses
      .filter((b) => filterByLocation(b.area, b.distanceKm))
      .sort((a, b) => {
        const aAreaMatch = cleanArea && matchesArea(a.area, cleanArea) ? 0 : 1;
        const bAreaMatch = cleanArea && matchesArea(b.area, cleanArea) ? 0 : 1;
        if (aAreaMatch !== bAreaMatch) return aAreaMatch - bAreaMatch;
        return a.distanceKm - b.distanceKm;
      });

    const bizMap = new Map(businesses.map((b) => [b.id, b.name]));
    const products: MarketplaceProduct[] = prodRes.rows
      .filter((p) => bizMap.has(String(p.business_id)))
      .map((p) => ({
        id: String(p.id),
        businessId: String(p.business_id),
        businessName: bizMap.get(String(p.business_id)) ?? 'Nearby Shop',
        name: String(p.name),
        category: String(p.category),
        price: Number(p.price),
        mrp: Number(p.mrp),
        stock: Number(p.stock),
        description: String(p.description ?? ''),
      }));

    const technicians: NearbyTechnician[] = techRes.rows
      .map((t) => {
        const areaStr = String(t.area);
        return {
          id: String(t.id),
          name: String(t.name),
          phone: String(t.phone),
          specialty: parseJsonStringArray(t.specialty_json),
          area: areaStr,
          distanceKm: computeDistance(areaStr, Number(t.distance_km)),
          rating: Number(t.rating),
          jobsCompleted: Number(t.jobs_completed),
          experienceYears: Number(t.experience_years),
          verified: Boolean(t.verified),
          responseMins: Number(t.response_mins),
          warrantyDays: Number(t.warranty_days),
          badge: String(t.badge),
          photoUri: String(t.photo_uri ?? ''),
        };
      })
      .filter((t) => filterByLocation(t.area, t.distanceKm))
      .sort((a, b) => {
        const aAreaMatch = cleanArea && matchesArea(a.area, cleanArea) ? 0 : 1;
        const bAreaMatch = cleanArea && matchesArea(b.area, cleanArea) ? 0 : 1;
        if (aAreaMatch !== bAreaMatch) return aAreaMatch - bAreaMatch;
        return a.distanceKm - b.distanceKm;
      });

    const showcasePosts: ShowcasePost[] = showcaseRes.rows
      .map((r) => ({
        id: String(r.id),
        businessId: (r.business_id as string) || undefined,
        authorPhone: String(r.author_phone),
        partnerName: String(r.partner_name),
        businessName: String(r.business_name),
        category: String(r.category),
        area: String(r.area),
        title: String(r.title),
        caption: String(r.caption),
        mediaType: (r.media_type as 'image' | 'video') || 'image',
        mediaUri: String(r.media_uri),
        startingPrice: Number(r.starting_price),
        serviceId: String(r.service_id),
        likesCount: Number(r.likes_count),
        createdAt: Number(r.created_at_ms ?? Date.now()),
      }))
      .filter((p) => {
        const dist = computeDistance(p.area, 1.5);
        return filterByLocation(p.area, dist);
      });

    return {
      query: {
        area: cleanArea,
        lat: queryCoords?.lat ?? null,
        lon: queryCoords?.lon ?? null,
        radiusKm,
      },
      businesses,
      products,
      technicians,
      showcasePosts,
    };
  }
}
