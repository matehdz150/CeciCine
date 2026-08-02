import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

export const TABLE = process.env.WATCH_PROGRESS_TABLE || "ceci-watch-progress";
const REGION = process.env.AWS_REGION || "us-east-1";

/**
 * Una sola tabla para todo, particionada por `scope`:
 *   - "global"    -> Seguir viendo
 *   - "favorites" -> Mi lista
 * Comparten llave e infraestructura, y la politica de IAM sigue igual.
 */
export const SCOPE_CONTINUE = "global";
export const SCOPE_FAVORITES = "favorites";
export const SCOPE_SUBTITLES = "subtitles";

// Sin credenciales explicitas: en la EC2 el SDK las toma del rol de instancia.
export const docClient = DynamoDBDocumentClient.from(
  new DynamoDBClient({ region: REGION }),
  { marshallOptions: { removeUndefinedValues: true } },
);
