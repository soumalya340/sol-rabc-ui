import { AnchorProvider, BN, Program } from "@coral-xyz/anchor";
import type { AnchorWallet } from "@solana/wallet-adapter-react";
import { PublicKey, Keypair, Connection } from "@solana/web3.js";
import { TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import RBAC_IDL from "../idl/sol_rbac.json";

export type Network = "devnet" | "mainnet";

const DEFAULT_PROGRAM_ID = new PublicKey((RBAC_IDL as { address: string }).address);

function seeds() {
  const enc = (s: string) => Buffer.from ? Buffer.from(s) : new TextEncoder().encode(s) as unknown as Buffer;
  return {
    ORG:            enc("organization"),
    ROLE:           enc("role"),
    ROLE_ASSIGNMENT:enc("role_assignment"),
    GLOBAL_STATE:   enc("global_state"),
    MANAGED_MINT:   enc("managed_mint"),
    THAW_EXTRA:     enc("thaw_extra_account_metas"),
    FREEZE_EXTRA:   enc("freeze_extra_account_metas"),
  };
}

type IdlJson = typeof RBAC_IDL;

function getProgramId(network: Network): PublicKey {
  const env = network === "mainnet" ? process.env.NEXT_PUBLIC_RBAC_PROGRAM_ID_MAINNET : process.env.NEXT_PUBLIC_RBAC_PROGRAM_ID_DEVNET;
  return env ? new PublicKey(env) : DEFAULT_PROGRAM_ID;
}

function getDummyWallet(): AnchorWallet {
  return {
    publicKey: new PublicKey("11111111111111111111111111111111"),
    signTransaction: async (tx) => tx,
    signAllTransactions: async (txs) => txs,
  };
}

function getIdlForNetwork(network: Network): IdlJson {
  return {
    ...(RBAC_IDL as IdlJson),
    address: getProgramId(network).toBase58(),
  };
}

function getReadOnlyProgram(connection: Connection, network: Network): Program {
  const provider = new AnchorProvider(connection, getDummyWallet(), { commitment: "confirmed" });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return new Program(getIdlForNetwork(network) as any, provider);
}

function getProgram(connection: Connection, wallet: AnchorWallet, network: Network): Program {
  const provider = new AnchorProvider(connection, wallet, { commitment: "confirmed" });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return new Program(getIdlForNetwork(network) as any, provider);
}

function solscanLink(tx: string, network: Network): string {
  return network === "devnet" ? `https://solscan.io/tx/${tx}?cluster=devnet` : `https://solscan.io/tx/${tx}`;
}

export const PERMISSIONS = {
  CAN_TRANSFER: 1,
  CAN_RECEIVE: 2,
  CAN_FREEZE: 4,
  CAN_ADMIN: 8,
  CAN_MINT: 16,
} as const;

export function encodePermissions(selected: number[]): number {
  return selected.reduce((acc, p) => acc | p, 0);
}

export function decodePermissions(mask: number): number[] {
  return Object.values(PERMISSIONS).filter((bit) => (mask & bit) === bit);
}

export function getGlobalStatePda(network: Network): PublicKey {
  const s = seeds();
  const [pda] = PublicKey.findProgramAddressSync([s.GLOBAL_STATE], getProgramId(network));
  return pda;
}

export function getOrganizationPda(authority: PublicKey, name: string, network: Network): PublicKey {
  if (name == null || name === "") {
    throw new Error("Organization name is required");
  }
  const s = seeds();
  const [pda] = PublicKey.findProgramAddressSync([s.ORG, authority.toBuffer(), Buffer.from(name)], getProgramId(network));
  return pda;
}

export function getRolePda(organization: PublicKey, roleName: string, network: Network): PublicKey {
  if (roleName == null || roleName === "") {
    throw new Error("Role name is required");
  }
  const s = seeds();
  const [pda] = PublicKey.findProgramAddressSync([s.ROLE, organization.toBuffer(), Buffer.from(roleName)], getProgramId(network));
  return pda;
}

export function getRoleAssignmentPda(
  organization: PublicKey,
  role: PublicKey,
  wallet: PublicKey,
  network: Network,
): PublicKey {
  const s = seeds();
  const [pda] = PublicKey.findProgramAddressSync(
    [s.ROLE_ASSIGNMENT, organization.toBuffer(), role.toBuffer(), wallet.toBuffer()],
    getProgramId(network),
  );
  return pda;
}

export function getManagedMintPda(organization: PublicKey, mint: PublicKey, network: Network): PublicKey {
  const s = seeds();
  const [pda] = PublicKey.findProgramAddressSync([s.MANAGED_MINT, organization.toBuffer(), mint.toBuffer()], getProgramId(network));
  return pda;
}

export function getThawExtraMetasPda(mint: PublicKey, network: Network): PublicKey {
  const s = seeds();
  const [pda] = PublicKey.findProgramAddressSync([s.THAW_EXTRA, mint.toBuffer()], getProgramId(network));
  return pda;
}

export function getFreezeExtraMetasPda(mint: PublicKey, network: Network): PublicKey {
  const s = seeds();
  const [pda] = PublicKey.findProgramAddressSync([s.FREEZE_EXTRA, mint.toBuffer()], getProgramId(network));
  return pda;
}

export async function viewGlobalState(connection: Connection, network: Network) {
  const program = getReadOnlyProgram(connection, network);
  const globalState = getGlobalStatePda(network);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const account = await (program.account as any).globalState.fetch(globalState);
  return {
    pda: globalState.toBase58(),
    authority: account.authority.toBase58(),
    totalOrgs: account.totalOrgs.toString(),
    totalMints: account.totalMints.toString(),
    feeReceiver: account.feeReceiver.toBase58(),
  };
}

export async function viewOrganization(connection: Connection, params: { authority: string; name: string; network: Network }) {
  if (!params.authority?.trim()) throw new Error("Authority pubkey is required");
  const program = getReadOnlyProgram(connection, params.network);
  const organization = getOrganizationPda(new PublicKey(params.authority), params.name, params.network);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const account = await (program.account as any).organization.fetch(organization);
  return {
    pda: organization.toBase58(),
    authority: account.authority.toBase58(),
    name: account.name,
    roleCount: account.roleCount,
    mintCount: account.mintCount,
  };
}

export async function viewRole(connection: Connection, params: { organization: string; roleName: string; network: Network }) {
  if (!params.organization?.trim()) throw new Error("Organization PDA is required");
  const program = getReadOnlyProgram(connection, params.network);
  const role = getRolePda(new PublicKey(params.organization), params.roleName, params.network);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const account = await (program.account as any).role.fetch(role);
  const permissions = Number(account.permissions);
  return {
    pda: role.toBase58(),
    organization: account.organization.toBase58(),
    name: account.name,
    permissions,
    permissionsDecoded: decodePermissions(permissions),
    assignmentCount: account.assignmentCount,
  };
}

export async function viewRoleAssignment(
  connection: Connection,
  params: { organization: string; role: string; wallet: string; network: Network },
) {
  if (!params.organization?.trim()) throw new Error("Organization PDA is required");
  if (!params.role?.trim()) throw new Error("Role PDA is required");
  if (!params.wallet?.trim()) throw new Error("Wallet pubkey is required");
  const program = getReadOnlyProgram(connection, params.network);
  const roleAssignment = getRoleAssignmentPda(
    new PublicKey(params.organization),
    new PublicKey(params.role),
    new PublicKey(params.wallet),
    params.network,
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const account = await (program.account as any).roleAssignment.fetch(roleAssignment);
  return {
    pda: roleAssignment.toBase58(),
    organization: account.organization.toBase58(),
    role: account.role.toBase58(),
    wallet: account.wallet.toBase58(),
    assignedAt: account.assignedAt.toString(),
    assignedBy: account.assignedBy.toBase58(),
  };
}

export async function viewManagedMint(
  connection: Connection,
  params: { organization: string; mint: string; network: Network },
) {
  if (!params.organization?.trim()) throw new Error("Organization PDA is required");
  if (!params.mint?.trim()) throw new Error("Mint address is required");
  const program = getReadOnlyProgram(connection, params.network);
  const managedMint = getManagedMintPda(new PublicKey(params.organization), new PublicKey(params.mint), params.network);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const account = await (program.account as any).managedMint.fetch(managedMint);
  return {
    pda: managedMint.toBase58(),
    organization: account.organization.toBase58(),
    mint: account.mint.toBase58(),
    tokenType: account.tokenType,
    hasTransferFee: account.hasTransferFee,
    hasTransferHook: account.hasTransferHook,
    hasMemoRequired: account.hasMemoRequired,
    hasTokenAcl: account.hasTokenAcl,
    transferFeeBps: account.transferFeeBps,
    maxTransferFee: account.maxTransferFee.toString(),
    transferHookProgram: account.transferHookProgram.toBase58(),
  };
}

export async function initializeGlobal(connection: Connection, wallet: AnchorWallet, params: { network: Network }) {
  const program = getProgram(connection, wallet, params.network);
  const globalState = getGlobalStatePda(params.network);
  const tx = await program.methods
    .initializeGlobal()
    .rpc();
  return { tx, link: solscanLink(tx, params.network), globalState: globalState.toBase58() };
}

export async function createOrg(
  connection: Connection,
  wallet: AnchorWallet,
  params: { name: string; network: Network },
) {
  if (!params.name?.trim()) throw new Error("Organization name is required");
  const program = getProgram(connection, wallet, params.network);
  const globalState = getGlobalStatePda(params.network);
  const organization = getOrganizationPda(wallet.publicKey, params.name, params.network);
  const tx = await program.methods
    .createOrg(params.name)
    .rpc();
  return { tx, link: solscanLink(tx, params.network), organization: organization.toBase58() };
}

export async function createRole(
  connection: Connection,
  wallet: AnchorWallet,
  params: { organization: string; roleName: string; permissions: number; network: Network },
) {
  if (!params.organization?.trim()) throw new Error("Organization PDA is required");
  if (!params.roleName?.trim()) throw new Error("Role name is required");
  const program = getProgram(connection, wallet, params.network);
  const organization = new PublicKey(params.organization);
  const role = getRolePda(organization, params.roleName, params.network);
  const tx = await program.methods
    .createRole(params.roleName, params.permissions)
    .accountsPartial({
      organization,
    })
    .rpc();
  return { tx, link: solscanLink(tx, params.network), role: role.toBase58() };
}

export async function assignRole(
  connection: Connection,
  wallet: AnchorWallet,
  params: { organization: string; role: string; targetWallet: string; network: Network },
) {
  if (!params.organization?.trim()) throw new Error("Organization PDA is required");
  if (!params.role?.trim()) throw new Error("Role PDA is required");
  if (!params.targetWallet?.trim()) throw new Error("Target wallet is required");
  const program = getProgram(connection, wallet, params.network);
  const organization = new PublicKey(params.organization);
  const role = new PublicKey(params.role);
  const walletPk = new PublicKey(params.targetWallet);
  const roleAssignment = getRoleAssignmentPda(organization, role, walletPk, params.network);
  const tx = await program.methods
    .assignRole()
    .accountsPartial({
      organization,
      role,
      wallet: walletPk,
    })
    .rpc();
  return { tx, link: solscanLink(tx, params.network), roleAssignment: roleAssignment.toBase58() };
}

export async function revokeRole(
  connection: Connection,
  wallet: AnchorWallet,
  params: { organization: string; role: string; targetWallet: string; network: Network },
) {
  if (!params.organization?.trim()) throw new Error("Organization PDA is required");
  if (!params.role?.trim()) throw new Error("Role PDA is required");
  if (!params.targetWallet?.trim()) throw new Error("Target wallet is required");
  const program = getProgram(connection, wallet, params.network);
  const organization = new PublicKey(params.organization);
  const role = new PublicKey(params.role);
  const walletPk = new PublicKey(params.targetWallet);
  const roleAssignment = getRoleAssignmentPda(organization, role, walletPk, params.network);
  const tx = await program.methods
    .revokeRole()
    .accountsPartial({
      organization,
      role,
      wallet: walletPk,
      roleAssignment,
    })
    .rpc();
  return { tx, link: solscanLink(tx, params.network), roleAssignment: roleAssignment.toBase58() };
}

export async function createToken(
  connection: Connection,
  wallet: AnchorWallet,
  params: {
    organization: string;
    tokenType: "fungible" | "nonFungible";
    name: string;
    symbol: string;
    uri: string;
    transferFeeBps?: number;
    maxTransferFee?: string;
    transferHookProgram?: string;
    memoRequired: boolean;
    tokenAclEnabled: boolean;
    network: Network;
  },
) {
  if (!params.organization?.trim()) throw new Error("Organization PDA is required");
  if (!params.name?.trim()) throw new Error("Token name is required");
  if (!params.symbol?.trim()) throw new Error("Token symbol is required");
  if (!params.uri?.trim()) throw new Error("Metadata URI is required");
  const program = getProgram(connection, wallet, params.network);
  const organization = new PublicKey(params.organization);
  const mint = Keypair.generate();
  const managedMint = getManagedMintPda(organization, mint.publicKey, params.network);

  const tx = await program.methods
    .createToken({
      tokenType: params.tokenType === "fungible" ? { fungible: {} } : { nonFungible: {} },
      name: params.name,
      symbol: params.symbol,
      uri: params.uri,
      transferFeeBps: params.transferFeeBps ?? null,
      maxTransferFee: params.maxTransferFee ? new BN(params.maxTransferFee) : null,
      transferHookProgram: params.transferHookProgram ? new PublicKey(params.transferHookProgram) : null,
      memoRequired: params.memoRequired,
      tokenAclEnabled: params.tokenAclEnabled,
    })
    .accountsPartial({
      organization,
      mint: mint.publicKey,
      managedMint,
      tokenProgram: TOKEN_2022_PROGRAM_ID,
    })
    .signers([mint])
    .rpc();

  return {
    tx,
    link: solscanLink(tx, params.network),
    mint: mint.publicKey.toBase58(),
    managedMint: managedMint.toBase58(),
  };
}

export async function initializeExtraMetas(
  connection: Connection,
  wallet: AnchorWallet,
  params: { mint: string; network: Network },
) {
  if (!params.mint?.trim()) throw new Error("Mint address is required");
  const program = getProgram(connection, wallet, params.network);
  const mint = new PublicKey(params.mint);
  const thawExtraMetas = getThawExtraMetasPda(mint, params.network);
  const freezeExtraMetas = getFreezeExtraMetasPda(mint, params.network);
  const tx = await program.methods
    .initializeExtraMetas()
    .accountsPartial({
      mint,
      thawExtraMetas,
      freezeExtraMetas,
    })
    .rpc();

  return {
    tx,
    link: solscanLink(tx, params.network),
    thawExtraMetas: thawExtraMetas.toBase58(),
    freezeExtraMetas: freezeExtraMetas.toBase58(),
  };
}
