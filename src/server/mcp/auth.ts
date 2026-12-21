import type { AuthInfo } from "@modelcontextprotocol/server";
import { and,eq,gt,isNull } from "drizzle-orm";
import { hashOpaqueToken } from "../auth/tokens";
import { getDb } from "../db/client";
import { apiTokens,conversations,type EffectiveConstraints } from "../db/schema";

export type McpRequestContext={userId:string;conversationId:string|null};

export async function verifyMcpBearer(_request:Request,bearerToken?:string):Promise<AuthInfo|undefined>{
 if(!bearerToken||bearerToken.length>256)return undefined;
 const [row]=await getDb().select({userId:apiTokens.userId,expiresAt:apiTokens.expiresAt})
  .from(apiTokens).where(and(
   eq(apiTokens.tokenHash,hashOpaqueToken(bearerToken)),
   gt(apiTokens.expiresAt,new Date()),isNull(apiTokens.revokedAt)
  )).limit(1);
 if(!row)return undefined;
 return {token:bearerToken,clientId:row.userId,scopes:[],expiresAt:Math.floor(row.expiresAt.getTime()/1000)};
}

export async function mcpRequestContext(context:unknown):Promise<McpRequestContext>{
 const ctx=context as {authInfo?:AuthInfo;http?:{authInfo?:AuthInfo}};
 const auth=ctx.http?.authInfo??ctx.authInfo;
 if(!auth?.clientId||!auth.token)throw new Error("UNAUTHORIZED: MCP request has no resolved user.");
 const [token]=await getDb().select({label:apiTokens.label}).from(apiTokens).where(and(
  eq(apiTokens.tokenHash,hashOpaqueToken(auth.token)),gt(apiTokens.expiresAt,new Date()),isNull(apiTokens.revokedAt)
 )).limit(1);
 if(!token)throw new Error("UNAUTHORIZED: MCP token is no longer valid.");
 const conversationId=token.label?.startsWith("genie:")?token.label.slice("genie:".length):null;
 if(conversationId){
  const [conversation]=await getDb().select({id:conversations.id}).from(conversations).where(and(
   eq(conversations.id,conversationId),eq(conversations.userId,auth.clientId)
  )).limit(1);
  if(!conversation)throw new Error("FORBIDDEN: MCP conversation does not belong to this user.");
 }
 return {userId:auth.clientId,conversationId};
}

export async function loadConversationConstraints(userId:string,conversationId:string|null):Promise<EffectiveConstraints>{
 if(!conversationId)return {};
 const [conversation]=await getDb().select({constraints:conversations.constraints}).from(conversations)
  .where(and(eq(conversations.id,conversationId),eq(conversations.userId,userId))).limit(1);
 return conversation?.constraints as EffectiveConstraints??{};
}
