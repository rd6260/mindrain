import { NextRequest, NextResponse } from 'next/server';
import { ARCHITECTURE_OF_PLAY } from '@/config/projects';
import { getProject } from '@/lib/projects';
import { mutateFormData } from '@/lib/projects/orders';
import { requireAdmin } from '@/lib/payments/admin';

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/**
 * Admin only: edit the details of an Architecture of Play registration.
 * Payment records and the paid flag are never touched here.
 */
export async function POST(req: NextRequest) {
  try {
    const supabase = await requireAdmin();
    if (!supabase) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const { registration_id, form_data } = (await req.json()) ?? {};
    if (!registration_id || !form_data || typeof form_data !== 'object') {
      return NextResponse.json({ error: 'Missing registration_id or form_data' }, { status: 400 });
    }

    const { data: reg } = await supabase
      .from('registrations_v3')
      .select('id, event_id, team_id, form_data, events(code_name)')
      .eq('id', registration_id)
      .maybeSingle();
    if (!reg) return NextResponse.json({ error: 'Registration not found' }, { status: 404 });
    const project = getProject(reg.event_id);
    if (reg.event_id !== ARCHITECTURE_OF_PLAY.eventId || !project) {
      return NextResponse.json({ error: 'Editing is not available for this event' }, { status: 400 });
    }

    const changes = {
      country: text(form_data.country),
      group: form_data.group,
      category: form_data.category,
      team_type: form_data.team_type,
      members: Array.isArray(form_data.members)
        ? form_data.members.map((m: any) => ({
            name: text(m?.name),
            email: text(m?.email),
            phone: text(m?.phone),
            institute: text(m?.institute),
            academic_year: Number(m?.academic_year),
            institute_id_url: text(m?.institute_id_url),
          }))
        : null,
    };
    const invalid = project.validateFormData(changes);
    if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });

    // The team ID encodes group, category and entry type: rebuild it (same number) if one of them changed.
    const before = (reg.form_data ?? {}) as Record<string, any>;
    let teamId: string = reg.team_id;
    if ((['group', 'category', 'team_type'] as const).some(k => before[k] !== changes[k])) {
      const codeName = (reg as any).events?.code_name;
      const sequence = parseInt(reg.team_id?.split('-').pop() || '', 10);
      if (codeName && !Number.isNaN(sequence)) {
        teamId = project.buildTeamId({ codeName, formData: changes, sequence });
      }
    }
    if (teamId !== reg.team_id) {
      const { error } = await supabase.from('registrations_v3').update({ team_id: teamId }).eq('id', registration_id);
      if (error) {
        console.error('Admin edit: team_id update failed', error);
        const message = error.code === '23505' ? `Team ID ${teamId} is already taken` : 'Failed to update the team ID';
        return NextResponse.json({ error: message }, { status: 500 });
      }
    }

    // Keys the edit form doesn't cover (e.g. referral code) are kept.
    const saved = await mutateFormData(supabase, registration_id, stored => ({ ...stored, ...changes }));
    if (!saved.ok) {
      if (teamId !== reg.team_id) {
        await supabase.from('registrations_v3').update({ team_id: reg.team_id }).eq('id', registration_id);
      }
      return NextResponse.json({ error: saved.error }, { status: 500 });
    }

    return NextResponse.json({ form_data: saved.stored, team_id: teamId });
  } catch (error) {
    console.error('Admin edit registration error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
