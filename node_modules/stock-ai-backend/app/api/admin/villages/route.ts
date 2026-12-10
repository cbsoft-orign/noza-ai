import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { readAdminSession, verifyAdminMutationOrigin } from '@/lib/admin-auth';
import { getRwandaCellAddress, getRwandaLocationOptions } from '@/lib/rwanda-locations';
import {
  CustomVillageStorageUnavailableError,
  createShopVillage,
  deleteShopVillage,
  getCustomShopVillages,
  updateShopVillage,
} from '@/lib/villages';

const VillageNameSchema = z.string().trim().min(2, 'Village name must contain at least 2 characters.').max(80);
const CreateVillageSchema = z.object({
  cellId: z.string().min(1, 'Select a cell for this village.'),
  name: VillageNameSchema,
});
const UpdateVillageSchema = z.object({
  id: z.string().uuid(),
  cellId: z.string().min(1, 'Select a cell for this village.'),
  name: VillageNameSchema,
});
const DeleteVillageSchema = z.object({ id: z.string().uuid() });

function unauthorizedResponse() {
  return NextResponse.json({ ok: false, message: 'Super Admin authentication required.' }, { status: 401 });
}

function forbiddenOriginResponse(request: NextRequest) {
  if (verifyAdminMutationOrigin(request)) return null;
  return NextResponse.json({ ok: false, message: 'Forbidden origin' }, { status: 403 });
}

async function villagesWithAddress() {
  const villages = await getCustomShopVillages();
  return villages.map((village) => ({
    ...village,
    address: getRwandaCellAddress(village.cellId),
  }));
}

export async function GET(request: NextRequest) {
  if (!readAdminSession(request)) return unauthorizedResponse();
  try {
    return NextResponse.json({ ok: true, villages: await villagesWithAddress() });
  } catch (error) {
    console.error('Admin custom village list failed', error);
    if (error instanceof CustomVillageStorageUnavailableError) {
      return NextResponse.json(
        { ok: false, message: 'Apply the administrative-location migration to manage custom villages.' },
        { status: 503 }
      );
    }
    return NextResponse.json({ ok: false, message: 'Failed to load custom villages.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const session = readAdminSession(request);
  if (!session) return unauthorizedResponse();
  const originError = forbiddenOriginResponse(request);
  if (originError) return originError;

  try {
    const parsed = CreateVillageSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, message: parsed.error.issues[0]?.message || 'Invalid village payload.' },
        { status: 400 }
      );
    }
    if (!getRwandaCellAddress(parsed.data.cellId)) {
      return NextResponse.json({ ok: false, message: 'Select a valid Rwanda cell.' }, { status: 400 });
    }
    const existing = await getRwandaLocationOptions('village', parsed.data.cellId);
    if (!existing?.customVillagesAvailable) {
      return NextResponse.json({ ok: false, message: 'Apply the administrative-location migration to manage custom villages.' }, { status: 503 });
    }
    if (existing.locations.some((village) => village.name.toLocaleLowerCase() === parsed.data.name.toLocaleLowerCase())) {
      return NextResponse.json({ ok: false, message: 'A village with that name already exists in this cell.' }, { status: 409 });
    }

    const result = await createShopVillage({ ...parsed.data, adminEmail: session.email });
    if (!result.ok) {
      return NextResponse.json({ ok: false, message: result.message }, { status: result.statusCode });
    }
    return NextResponse.json({ ok: true, villages: await villagesWithAddress() }, { status: result.statusCode });
  } catch (error) {
    console.error('Admin custom village creation failed', error);
    return NextResponse.json({ ok: false, message: 'Failed to create custom village.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const session = readAdminSession(request);
  if (!session) return unauthorizedResponse();
  const originError = forbiddenOriginResponse(request);
  if (originError) return originError;

  try {
    const parsed = UpdateVillageSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, message: parsed.error.issues[0]?.message || 'Invalid village payload.' },
        { status: 400 }
      );
    }
    if (!getRwandaCellAddress(parsed.data.cellId)) {
      return NextResponse.json({ ok: false, message: 'Select a valid Rwanda cell.' }, { status: 400 });
    }
    const existing = await getRwandaLocationOptions('village', parsed.data.cellId);
    if (!existing?.customVillagesAvailable) {
      return NextResponse.json({ ok: false, message: 'Apply the administrative-location migration to manage custom villages.' }, { status: 503 });
    }
    if (existing.locations.some((village) =>
      village.id !== parsed.data.id &&
      village.name.toLocaleLowerCase() === parsed.data.name.toLocaleLowerCase()
    )) {
      return NextResponse.json({ ok: false, message: 'A village with that name already exists in this cell.' }, { status: 409 });
    }

    const result = await updateShopVillage({ ...parsed.data, adminEmail: session.email });
    if (!result.ok) {
      return NextResponse.json({ ok: false, message: result.message }, { status: result.statusCode });
    }
    return NextResponse.json({ ok: true, villages: await villagesWithAddress() });
  } catch (error) {
    console.error('Admin custom village update failed', error);
    return NextResponse.json({ ok: false, message: 'Failed to update custom village.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const session = readAdminSession(request);
  if (!session) return unauthorizedResponse();
  const originError = forbiddenOriginResponse(request);
  if (originError) return originError;

  try {
    const parsed = DeleteVillageSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, message: parsed.error.issues[0]?.message || 'Invalid village ID.' },
        { status: 400 }
      );
    }
    const result = await deleteShopVillage({ ...parsed.data, adminEmail: session.email });
    if (!result.ok) {
      return NextResponse.json({ ok: false, message: result.message }, { status: result.statusCode });
    }
    return NextResponse.json({ ok: true, villages: await villagesWithAddress() });
  } catch (error) {
    console.error('Admin custom village deletion failed', error);
    if (error instanceof CustomVillageStorageUnavailableError) {
      return NextResponse.json(
        { ok: false, message: 'Apply the administrative-location migration to manage custom villages.' },
        { status: 503 }
      );
    }
    return NextResponse.json({ ok: false, message: 'Failed to delete custom village.' }, { status: 500 });
  }
}
