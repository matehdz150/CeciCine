import {
  DeleteCommand,
  PutCommand,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";
import { docClient, SCOPE_FAVORITES, TABLE } from "@/lib/dynamo";

/**
 * "Mi lista": favoritos guardados a mano. Global igual que Seguir viendo, y
 * sin TTL a proposito — lo que guardas se queda hasta que tu lo quites.
 */

export type MyListItem = {
  mediaId: string;
  tmdbId: string;
  kind: "movie" | "tv";
  title: string;
  posterPath?: string;
  backdropPath?: string;
  year?: string;
  rating?: number;
  addedAt: number;
};

/** A diferencia de Seguir viendo, aqui la serie se guarda completa, no un episodio. */
export function buildFavoriteId(kind: "movie" | "tv", tmdbId: string) {
  return `${kind}:${tmdbId}`;
}

export async function listFavorites(): Promise<MyListItem[]> {
  const result = await docClient.send(
    new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: "#s = :s",
      ExpressionAttributeNames: { "#s": "scope" },
      ExpressionAttributeValues: { ":s": SCOPE_FAVORITES },
    }),
  );

  const items = (result.Items || []) as (MyListItem & { scope: string })[];

  return items
    .sort((a, b) => b.addedAt - a.addedAt)
    .map(({ scope: _scope, ...rest }) => rest);
}

export async function addFavorite(item: Omit<MyListItem, "addedAt">) {
  // Sin `expiresAt`: el TTL de la tabla solo borra items que lo traen, asi que
  // los favoritos no caducan.
  await docClient.send(
    new PutCommand({
      TableName: TABLE,
      Item: {
        scope: SCOPE_FAVORITES,
        ...item,
        addedAt: Date.now(),
      },
    }),
  );
}

export async function removeFavorite(mediaId: string) {
  await docClient.send(
    new DeleteCommand({
      TableName: TABLE,
      Key: { scope: SCOPE_FAVORITES, mediaId },
    }),
  );
}
