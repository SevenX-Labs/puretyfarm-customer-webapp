function getSupabaseConfig(): { url: string; secretKey: string } {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const secretKey = process.env.SUPABASE_SECRET_KEY?.trim();

  if (!url || !secretKey) {
    throw new Error(
      "Missing required environment variables: SUPABASE_URL and SUPABASE_SECRET_KEY."
    );
  }

  return { url, secretKey };
}

export interface StateItem {
  id: string;
  name: string;
}

export interface CityItem {
  id: string;
  name: string;
  stateId: string;
}

export interface AreaItem {
  id: string;
  name: string;
  cityId: string;
  pincode: string;
}

async function fetchLocationRows(
  source: string,
  paths: string[]
): Promise<Record<string, unknown>[]> {
  const { url: supabaseUrl, secretKey } = getSupabaseConfig();
  let lastError: unknown = null;

  for (const path of paths) {
    try {
      const res = await fetch(`${supabaseUrl}${path}`, {
        headers: {
          apikey: secretKey,
          Authorization: "Bearer " + secretKey,
        },
        cache: "no-store",
      });

      if (!res.ok) {
        const msg = `[${source}] HTTP error ${res.status}`;
        console.warn(msg);
        lastError = new Error(msg);
        continue;
      }

      const data = await res.json();
      return Array.isArray(data) ? data : [];
    } catch (err) {
      console.error(`[${source} error]`, err);
      lastError = err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`[${source}] Failed to fetch location rows`);
}

export async function fetchStatesFromSupabase(): Promise<StateItem[]> {
  const rows = await fetchLocationRows("fetchStatesFromSupabase", [
    `/rest/v1/states?select=id,name,isActive&isActive=eq.true&order=name.asc`,
    `/rest/v1/states?select=id,name,isActive:is_active&is_active=eq.true&order=name.asc`,
  ]);

  return rows
    .map((row) => ({
      id: String(row.id ?? ""),
      name: String(row.name ?? ""),
    }))
    .filter((state) => Boolean(state.id && state.name));
}

export async function fetchCitiesFromSupabase(
  stateId: string
): Promise<CityItem[]> {
  if (!stateId) return [];

  const encodedStateId = encodeURIComponent(stateId);
  const rows = await fetchLocationRows("fetchCitiesFromSupabase", [
    `/rest/v1/cities?select=id,name,stateId,isActive&isActive=eq.true&stateId=eq.${encodedStateId}&order=name.asc`,
    `/rest/v1/cities?select=id,name,stateId:state_id,isActive:is_active&is_active=eq.true&state_id=eq.${encodedStateId}&order=name.asc`,
  ]);

  return rows
    .map((row) => ({
      id: String(row.id ?? ""),
      name: String(row.name ?? ""),
      stateId: String(row.stateId ?? ""),
    }))
    .filter((city) => Boolean(city.id && city.name && city.stateId));
}

export async function fetchAreasFromSupabase(cityId: string): Promise<AreaItem[]> {
  if (!cityId) return [];

  const encodedCityId = encodeURIComponent(cityId);
  const rows = await fetchLocationRows("fetchAreasFromSupabase", [
    `/rest/v1/areas?select=id,name,cityId,pincode,isActive&isActive=eq.true&cityId=eq.${encodedCityId}&order=name.asc`,
    `/rest/v1/areas?select=id,name,cityId:city_id,pincode,isActive:is_active&is_active=eq.true&city_id=eq.${encodedCityId}&order=name.asc`,
  ]);

  return rows
    .map((row) => ({
      id: String(row.id ?? ""),
      name: String(row.name ?? ""),
      cityId: String(row.cityId ?? ""),
      pincode: String(row.pincode ?? ""),
    }))
    .filter((area) => Boolean(area.id && area.name && area.cityId));
}
