'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { ARCHITECTURE_OF_PLAY } from '@/config/projects';

type Member = {
  name: string;
  email: string;
  phone: string;
  institute: string;
  academic_year: number;
  institute_id_url: string;
  file?: File | null;
};

const field = 'w-full px-3 py-2 bg-white border border-[#D0CEC2] rounded-xl outline-none focus:border-[#2C5F5F] disabled:opacity-60';
const label = 'block font-semibold text-[#1A1A1A] mb-1.5';

export default function EditAopRegistration({ registrationId, teamId, paid, formData, onClose, onSaved }: {
  registrationId: string;
  teamId: string;
  paid: boolean;
  formData: Record<string, any>;
  onClose: () => void;
  onSaved: (formData: Record<string, any>, teamId: string) => void;
}) {
  const [country, setCountry] = useState<string>(formData.country || 'India');
  const [group, setGroup] = useState<string>(formData.group || 'A');
  const [category, setCategory] = useState<string>(formData.category || '1');
  const [teamType, setTeamType] = useState<string>(formData.team_type || 'solo');
  const [members, setMembers] = useState<Member[]>(formData.members ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isIndian = country.trim().toLowerCase() === 'india';
  const years = category === '1' ? [1, 2] : [3, 4, 5];

  const update = (index: number, changes: Partial<Member>) =>
    setMembers(list => list.map((m, i) => (i === index ? { ...m, ...changes } : m)));

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const supabase = createClient();
      const processed = [];
      for (let i = 0; i < members.length; i++) {
        const { file, ...member } = members[i];
        if (file) {
          const name = `admin_${registrationId}_${Date.now()}_${i}.${file.name.split('.').pop()}`;
          const storage = supabase.storage.from(ARCHITECTURE_OF_PLAY.idUploadBucket);
          const { error: uploadError } = await storage.upload(name, file);
          if (uploadError) throw uploadError;
          member.institute_id_url = storage.getPublicUrl(name).data.publicUrl;
        }
        processed.push(member);
      }

      const res = await fetch('/api/v3/admin/update-registration', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          registration_id: registrationId,
          form_data: { country, group: isIndian ? group : 'A', category, team_type: teamType, members: processed },
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Failed to save the changes');
      onSaved(body.form_data, body.team_id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save the changes');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1A1A1A]/60 backdrop-blur-sm">
      <div className="bg-[#F8F7F2] rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 shadow-2xl border border-[#D0CEC2] text-sm">
        <h3 className="text-xl font-bold text-[#1A1A1A] mb-1">Edit Registration</h3>
        <p className="text-[#6B6B6B] mb-5">
          {teamId} · Changing group, category or entry type also changes the team ID.
          {paid && ' This registration is paid: the recorded payment is not changed, even if the fee would differ.'}
        </p>

        {error && (
          <div className="mb-4 p-3 bg-[#C85D3E]/10 border border-[#C85D3E]/30 rounded-xl text-[#C85D3E]">{error}</div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className={label}>Country</span>
            <input className={field} value={country} onChange={e => setCountry(e.target.value)} />
          </label>
          <label className="block">
            <span className={label}>Group</span>
            <select className={field} value={isIndian ? group : 'A'} disabled={!isIndian} onChange={e => setGroup(e.target.value)}>
              <option value="A">A — Monetary Award</option>
              <option value="B">B — No Monetary Award</option>
            </select>
          </label>
          <label className="block">
            <span className={label}>Category</span>
            <select className={field} value={category} onChange={e => setCategory(e.target.value)}>
              <option value="1">I — 1st &amp; 2nd year</option>
              <option value="2">II — 3rd, 4th &amp; 5th year</option>
            </select>
          </label>
          <label className="block">
            <span className={label}>Entry type</span>
            <select className={field} value={teamType} onChange={e => setTeamType(e.target.value)}>
              <option value="solo">Solo (1 member)</option>
              <option value="group">Group (2–3 members)</option>
            </select>
          </label>
        </div>

        <div className="mt-5 space-y-3">
          {members.map((m, i) => (
            <div key={i} className="bg-white rounded-xl border border-[#E5E3D7] p-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold uppercase tracking-widest text-[#2C5F5F]">Member {i + 1}</span>
                <button type="button" onClick={() => setMembers(list => list.filter((_, x) => x !== i))}
                  className="text-xs font-bold text-[#C85D3E] hover:underline">
                  Remove
                </button>
              </div>
              <div className="grid sm:grid-cols-2 gap-2">
                <input className={field} placeholder="Full name" value={m.name} onChange={e => update(i, { name: e.target.value })} />
                <input className={field} placeholder="Email" type="email" value={m.email} onChange={e => update(i, { email: e.target.value })} />
                <input className={field} placeholder="Phone" type="tel" value={m.phone} onChange={e => update(i, { phone: e.target.value })} />
                <input className={field} placeholder="Institute" value={m.institute} onChange={e => update(i, { institute: e.target.value })} />
                <select className={field} value={m.academic_year} onChange={e => update(i, { academic_year: Number(e.target.value) })}>
                  {!years.includes(Number(m.academic_year)) && <option value={m.academic_year}>Year {m.academic_year} (not in category)</option>}
                  {years.map(y => <option key={y} value={y}>Year {y}</option>)}
                </select>
                <div className="text-xs text-[#6B6B6B]">
                  Institute ID{' '}
                  {m.institute_id_url && (
                    <a href={m.institute_id_url} target="_blank" rel="noopener noreferrer" className="text-[#2C5F5F] font-bold underline">view current</a>
                  )}
                  <input type="file" accept="image/*" className="block w-full mt-1" onChange={e => update(i, { file: e.target.files?.[0] ?? null })} />
                </div>
              </div>
            </div>
          ))}
          {members.length < (teamType === 'solo' ? 1 : 3) && (
            <button type="button"
              onClick={() => setMembers(list => [...list, { name: '', email: '', phone: '', institute: '', academic_year: years[0], institute_id_url: '' }])}
              className="w-full py-2.5 border-2 border-dashed border-[#D0CEC2] rounded-xl font-semibold text-[#2C5F5F] hover:border-[#2C5F5F]">
              + Add member
            </button>
          )}
        </div>

        <div className="flex justify-end gap-3 mt-6">
          <button onClick={onClose} disabled={saving}
            className="px-5 py-2.5 rounded-xl font-semibold text-[#6B6B6B] bg-white border border-[#D0CEC2] hover:bg-[#F0EFE6] disabled:opacity-50">
            Cancel
          </button>
          <button onClick={save} disabled={saving}
            className="px-5 py-2.5 rounded-xl font-bold text-white bg-[#2C5F5F] hover:bg-[#1A4D4D] disabled:opacity-50">
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
}
