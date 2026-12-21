import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { client } from "@/lib/api-client";

const queryKey = ["custom-domain-availability"];
type Availability = { enabled: boolean };

export function useDomainAvailability() {
  return useQuery({
    queryKey,
    queryFn: async () => (await client.get<Availability>("/v1/public/custom-domains")).data,
    refetchInterval: 60_000,
    refetchOnWindowFocus: "always",
    staleTime: 15_000,
  });
}

export function useChangeDomainAvailability() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: async (enabled: boolean) =>
      (await client.patch<Availability>("/v1/admin/custom-domains", { enabled })).data,
    onSuccess: async (result) => {
      await cache.cancelQueries({ queryKey });
      cache.setQueryData(queryKey, result);
    },
  });
}
