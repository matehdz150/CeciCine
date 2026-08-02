import {
  DeleteCommand,
  PutCommand,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";
import { docClient, SCOPE_CONTINUE, TABLE } from "@/lib/dynamo";

/**
 * Lista global de "Seguir viendo": que se estuvo viendo y cuando, nada mas.
 * No se guarda el minuto ni se reanuda; al entrar, el titulo empieza de cero.
 */

const TTL_DAYS = 90;

export type ContinueWatchingItem = {
  mediaId: string;
  tmdbId: string;
  kind: "movie" | "tv";
  title: string;
  posterPath?: string;
  backdropPath?: string;
  season?: number;
  episode?: number;
  updatedAt: number;
};

export function buildMediaId(input: {
  kind: "movie" | "tv";
  tmdbId: string;
  season?: number;
  episode?: number;
}) {
  if (input.kind === "tv") {
    return `tv:${input.tmdbId}:${input.season ?? 1}:${input.episode ?? 1}`;
  }

  return `movie:${input.tmdbId}`;
}

export async function listContinueWatching(): Promise<ContinueWatchingItem[]> {
  const result = await docClient.send(
    new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: "#s = :s",
      ExpressionAttributeNames: { "#s": "scope" },
      ExpressionAttributeValues: { ":s": SCOPE_CONTINUE },
    }),
  );

  const items = (result.Items || []) as (ContinueWatchingItem & { scope: string })[];

  // DynamoDB ordena por sort key (mediaId), no por fecha. Son pocos items,
  // asi que ordenar aqui es mas simple que mantener un indice.
  return items
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map(({ scope: _scope, ...rest }) => rest);
}

export async function markWatched(item: Omit<ContinueWatchingItem, "updatedAt">) {
  const now = Date.now();

  // Put sobre la misma llave: volver a ver algo solo refresca su lugar en la
  // lista, no crea duplicados.
  await docClient.send(
    new PutCommand({
      TableName: TABLE,
      Item: {
        scope: SCOPE_CONTINUE,
        ...item,
        updatedAt: now,
        expiresAt: Math.floor(now / 1000) + TTL_DAYS * 24 * 60 * 60,
      },
    }),
  );
}

export async function removeContinueWatching(mediaId: string) {
  await docClient.send(
    new DeleteCommand({
      TableName: TABLE,
      Key: { scope: SCOPE_CONTINUE, mediaId },
    }),
  );
}
