'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { ARCHITECTURE_OF_PLAY, FUNCTION_FOLLOWS_FORM, MR_LENS_TROPHY, fromStoredFormData } from '@/config/projects';
import { capturedQuantity, capturedBreakdown } from '@/lib/projects/orders';
import { FFF_QUESTION_KEYS, FFF_QUESTIONS, FFF_ACCOMMODATION_LABELS, FFF_FEES_MINOR } from '@/lib/projects/functionFollowsForm';
import { MANUAL_PAYMENT_METHODS } from '@/lib/payments/manual';
import { architectureOfPlay } from '@/lib/projects/architectureOfPlay';
import EditAopRegistration from './EditAopRegistration';
import EditAopPayment from './EditAopPayment';

// ─── Types ────────────────────────────────────────────────────────────────────

type Event = {
  id: string;
  title: string;
  code_name: string;
};

type UserInfo = {
  id: string;
  name: string;
  role: string;
  institute: string | null;
  academic_year: number | null;
  academic_level: string | null;
};

type MemberDisplay = {
  id: string;
  name: string;
  email: string;
  phone: string;
  institute: string;
  academic_year: number | string;
  institute_id?: string;
};

type UnifiedRegistration = {
  id: string;
  created_at: string;
  group: string;
  category: string;
  team_type: string;
  country: string;
  paid: boolean;
  team_id: string;
  registration_by: string;
  user_info?: UserInfo | null;
  members: MemberDisplay[];
  source: 'v1' | 'v2' | 'v3';
  event_title: string;
  // v2-specific fields
  document?: string;
  // The Architecture of Play (v3): raw form_data, used for editing and pricing
  aop?: Record<string, any>;
  // The MR Lens Trophy (v3): a single participant who buys images in one or more orders
  lens?: {
    name: string;
    email: string;
    whatsapp: string;
    instagram: string;
    country: string;
    firstOrderImages: number;
    purchased: number; // images paid for (sum of captured orders)
    byCategory: Record<string, number>; // paid images per photography category
  };
  // Function Follows Form (v3, essay-based application instead of members)
  application?: {
    details: { name: string; email: string; whatsapp: string; academicYear: string; college: string; accommodation: string };
    answers: Record<string, string>;
    lorPath: string | null;
    documents: { name: string; path: string; size: number; type: string }[];
    stored: Record<string, any>; // raw form_data ({ form, progress })
  };
};

const toMembers = (regId: string, members: any[]): MemberDisplay[] =>
  members.map((m: any, i: number) => ({
    id: `${regId}-m${i}`,
    name: m.name || '',
    email: m.email || '',
    phone: m.phone || '',
    institute: m.institute || '',
    academic_year: m.academic_year || '',
    institute_id: m.institute_id_url,
  }));

// ─── Component ────────────────────────────────────────────────────────────────

export default function AdminRegistrationList() {
  const [events, setEvents] = useState<Event[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>('all');
  const [loadingEvents, setLoadingEvents] = useState(false);

  const [registrations, setRegistrations] = useState<UnifiedRegistration[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [filterPaid, setFilterPaid] = useState<'all' | 'paid' | 'unpaid'>('all');
  const [filterGroup, setFilterGroup] = useState<'all' | 'A' | 'B'>('all');
  const [filterCategory, setFilterCategory] = useState<'all' | '1' | '2'>('all');
  const [filterTeamType, setFilterTeamType] = useState<'all' | 'solo' | 'group'>('all');
  const [filterCountry, setFilterCountry] = useState<'all' | 'india' | 'international'>('all');
  const [sortBy, setSortBy] = useState<'time' | 'institute'>('time');

  const [registrationToDelete, setRegistrationToDelete] = useState<UnifiedRegistration | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [paymentToRemove, setPaymentToRemove] = useState<UnifiedRegistration | null>(null);
  const [isRemovingPayment, setIsRemovingPayment] = useState(false);

  const supabase = createClient();

  // ─── Fetch Events ─────────────────────────────────────────────────────────

  const fetchEvents = async () => {
    setLoadingEvents(true);
    try {
      const { data, error: fetchError } = await supabase
        .from('events')
        .select('id, title, code_name')
        .order('title');

      if (fetchError) throw fetchError;
      setEvents(data || []);
    } catch (err) {
      console.error('Failed to fetch events:', err);
    } finally {
      setLoadingEvents(false);
    }
  };

  // ─── Fetch Registrations ──────────────────────────────────────────────────

  const fetchRegistrations = async (eventId: string) => {
    setLoading(true);
    setError(null);

    try {
      const allRegs: UnifiedRegistration[] = [];

      // --- V1: registrations + members ---
      const v1Query = supabase
        .from('registrations')
        .select(`
          id,
          created_at,
          "group",
          category,
          team_type,
          country,
          paid,
          team_id,
          registration_by,
          event_id,
          events (
            id,
            title,
            code_name
          ),
          members (
            id,
            name,
            email,
            phone,
            institute,
            academic_year,
            institute_id
          )
        `)
        .order('created_at', { ascending: false });

      if (eventId !== 'all') {
        v1Query.eq('event_id', eventId);
      }

      const { data: v1Data, error: v1Error } = await v1Query;
      if (v1Error) console.error('V1 fetch error:', v1Error);

      if (v1Data) {
        for (const reg of v1Data as any[]) {
          const eventInfo = reg.events as Event | null;
          allRegs.push({
            id: reg.id,
            created_at: reg.created_at,
            group: reg.group || '',
            category: reg.category || '',
            team_type: reg.team_type || '',
            country: reg.country || '',
            paid: reg.paid,
            team_id: reg.team_id || '',
            registration_by: reg.registration_by,
            members: (reg.members || []).map((m: any) => ({
              id: m.id,
              name: m.name,
              email: m.email,
              phone: m.phone,
              institute: m.institute,
              academic_year: m.academic_year,
              institute_id: m.institute_id,
            })),
            source: 'v1',
            event_title: eventInfo?.title || 'Unknown Event',
          });
        }
      }

      // --- V2: registrations_2 (flat, single participant) ---
      const v2Query = supabase
        .from('registrations_2')
        .select(`
          id,
          created_at,
          "group",
          team_id,
          paid,
          registration_by,
          event_id,
          name,
          email,
          phone,
          institute,
          year_of_completion,
          document,
          events (
            id,
            title,
            code_name
          )
        `)
        .order('created_at', { ascending: false });

      if (eventId !== 'all') {
        v2Query.eq('event_id', eventId);
      }

      const { data: v2Data, error: v2Error } = await v2Query;
      if (v2Error) console.error('V2 fetch error:', v2Error);

      if (v2Data) {
        for (const reg of v2Data as any[]) {
          const eventInfo = reg.events as Event | null;
          allRegs.push({
            id: reg.id,
            created_at: reg.created_at,
            group: reg.group || '',
            category: '',
            team_type: 'solo',
            country: '',
            paid: reg.paid,
            team_id: reg.team_id || '',
            registration_by: reg.registration_by,
            members: [{
              id: reg.id,
              name: reg.name || '',
              email: reg.email || '',
              phone: reg.phone || '',
              institute: reg.institute || '',
              academic_year: reg.year_of_completion || '',
            }],
            source: 'v2',
            event_title: eventInfo?.title || 'Unknown Event',
            document: reg.document,
          });
        }
      }

      // --- V3: registrations_v3 (JSONB form_data) ---
      const v3Query = supabase
        .from('registrations_v3')
        .select(`
          id,
          created_at,
          registration_by,
          event_id,
          team_id,
          form_data,
          paid,
          referral_used,
          events (
            id,
            title,
            code_name
          )
        `)
        .order('created_at', { ascending: false });

      if (eventId !== 'all') {
        v3Query.eq('event_id', eventId);
      }

      const { data: v3Data, error: v3Error } = await v3Query;
      if (v3Error) console.error('V3 fetch error:', v3Error);

      if (v3Data) {
        for (const reg of v3Data as any[]) {
          const eventInfo = reg.events as Event | null;
          const fd = fromStoredFormData(reg.event_id, reg.form_data);
          const fdMembers = fd.members || [];
          const isFFF = reg.event_id === FUNCTION_FOLLOWS_FORM.eventId;
          const isLens = reg.event_id === MR_LENS_TROPHY.eventId;

          allRegs.push({
            id: reg.id,
            created_at: reg.created_at,
            group: fd.group || '',
            category: fd.category || '',
            team_type: fd.team_type || '',
            country: fd.country || '',
            paid: reg.paid,
            team_id: reg.team_id || '',
            registration_by: reg.registration_by,
            members: toMembers(reg.id, fdMembers),
            aop: reg.event_id === ARCHITECTURE_OF_PLAY.eventId ? fd : undefined,
            source: 'v3',
            event_title: eventInfo?.title || 'Unknown Event',
            lens: isLens
              ? {
                  name: fd.name || '',
                  email: fd.email || '',
                  whatsapp: fd.whatsapp || '',
                  instagram: fd.instagram || '',
                  country: fd.country || '',
                  firstOrderImages: Object.values((fd.categories ?? {}) as Record<string, number>).reduce((a, b) => a + (Number(b) || 0), 0),
                  purchased: capturedQuantity(reg.form_data),
                  byCategory: capturedBreakdown(reg.form_data),
                }
              : undefined,
            application: isFFF
              ? {
                  details: {
                    name: fd.name || '',
                    email: fd.email || '',
                    whatsapp: fd.whatsapp || '',
                    academicYear: fd.academic_year || '',
                    college: fd.college || '',
                    // Chosen on the payment page (saved when the order is created / paid).
                    accommodation:
                      fd.accommodation === 'with' || fd.accommodation === 'without'
                        ? `${FFF_ACCOMMODATION_LABELS[fd.accommodation as 'with' | 'without']}${reg.paid ? ' (paid)' : ''}`
                        : '',
                  },
                  answers: Object.fromEntries(FFF_QUESTION_KEYS.map(k => [k, fd[k] || ''])),
                  lorPath: fd.lor_path || null,
                  documents: Array.isArray(fd.documents) ? fd.documents : [],
                  stored: reg.form_data || {},
                }
              : undefined,
          });
        }
      }

      // Fetch user_info for submitters
      const userIds = Array.from(new Set(allRegs.map(r => r.registration_by).filter(Boolean)));
      if (userIds.length > 0) {
        const { data: userInfos } = await supabase
          .from('user_info')
          .select('id, name, role, institute, academic_year, academic_level')
          .in('id', userIds);

        if (userInfos) {
          const userInfoMap = new Map(userInfos.map(u => [u.id, u]));
          allRegs.forEach(r => {
            if (r.registration_by && userInfoMap.has(r.registration_by)) {
              r.user_info = userInfoMap.get(r.registration_by) as UserInfo;
            }
          });
        }
      }

      // Sort by time descending
      allRegs.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

      setRegistrations(allRegs);
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message || 'Failed to fetch registrations');
      } else {
        setError('Failed to fetch registrations');
      }
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // ─── Delete ───────────────────────────────────────────────────────────────

  const confirmDelete = async () => {
    if (!registrationToDelete) return;
    const reg = registrationToDelete;
    setIsDeleting(true);
    setError(null);

    try {
      if (reg.application) {
        // Function Follows Form: server deletes payments, referral points, the row and uploaded files.
        const res = await fetch('/api/v3/admin/delete-registration', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ registration_id: reg.id }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || 'Failed to delete registration');
      } else if (reg.source === 'v1') {
        // Delete member files from storage
        if (reg.members && reg.members.length > 0) {
          const pathsToDelete: string[] = [];
          const marker = '/object/public/college_id/';

          reg.members.forEach(member => {
            if (member.institute_id) {
              const markerIndex = member.institute_id.indexOf(marker);
              if (markerIndex !== -1) {
                const storagePath = member.institute_id
                  .slice(markerIndex + marker.length)
                  .split('?')[0];
                pathsToDelete.push(storagePath);
              }
            }
          });

          if (pathsToDelete.length > 0) {
            await supabase.storage.from('college_id').remove(pathsToDelete);
          }
        }

        // Delete from payments table
        await supabase.from('payments').delete().eq('registration_id', reg.id);

        // Delete from registrations table (members cascade)
        const { error: deleteError } = await supabase.from('registrations').delete().eq('id', reg.id);
        if (deleteError) throw deleteError;

      } else if (reg.source === 'v2') {
        // Delete document from storage if exists
        if (reg.document) {
          const marker = '/object/public/college_id/';
          const markerIndex = reg.document.indexOf(marker);
          if (markerIndex !== -1) {
            const storagePath = reg.document.slice(markerIndex + marker.length).split('?')[0];
            await supabase.storage.from('college_id').remove([storagePath]);
          }
        }

        // Delete from payments_2 table if exists
        await supabase.from('payments_2').delete().eq('registration_id', reg.id);

        // Delete from registrations_2
        const { error: deleteError } = await supabase.from('registrations_2').delete().eq('id', reg.id);
        if (deleteError) throw deleteError;

      } else if (reg.source === 'v3') {
        // Delete member files from storage (institute_id_url in form_data)
        if (reg.members && reg.members.length > 0) {
          const pathsToDelete: string[] = [];
          const marker = '/object/public/college_id/';

          reg.members.forEach(member => {
            if (member.institute_id) {
              const markerIndex = member.institute_id.indexOf(marker);
              if (markerIndex !== -1) {
                const storagePath = member.institute_id
                  .slice(markerIndex + marker.length)
                  .split('?')[0];
                pathsToDelete.push(storagePath);
              }
            }
          });

          if (pathsToDelete.length > 0) {
            await supabase.storage.from('college_id').remove(pathsToDelete);
          }
        }

        // Delete from payments_v3
        await supabase.from('payments_v3').delete().eq('registration_id', reg.id);

        // Delete from registrations_v3
        const { error: deleteError } = await supabase.from('registrations_v3').delete().eq('id', reg.id);
        if (deleteError) throw deleteError;
      }

      setRegistrations(prev => prev.filter(r => r.id !== reg.id));
      setRegistrationToDelete(null);

    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message || 'Failed to delete registration');
      } else {
        setError('Failed to delete registration');
      }
      console.error(err);
      window.scrollTo(0, 0);
    } finally {
      setIsDeleting(false);
    }
  };

  // ─── Function Follows Form: remove a recorded payment ──────────────────────

  const confirmRemovePayment = async () => {
    if (!paymentToRemove) return;
    const id = paymentToRemove.id;
    setIsRemovingPayment(true);
    setError(null);
    try {
      const res = await fetch('/api/v3/admin/remove-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ registration_id: id }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Failed to remove the payment');
      setRegistrations(prev => prev.map(r =>
        r.id === id && r.application
          ? {
              ...r,
              paid: false,
              application: {
                ...r.application,
                stored: body.form_data,
                details: { ...r.application.details, accommodation: r.application.details.accommodation.replace(' (paid)', '') },
              },
            }
          : r
      ));
      setPaymentToRemove(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove the payment');
      setPaymentToRemove(null);
      window.scrollTo(0, 0);
    } finally {
      setIsRemovingPayment(false);
    }
  };

  // ─── Function Follows Form: open the (private) Letter of Recommendation ───

  const openPrivateFile = async (path: string) => {
    const { data, error: signError } = await supabase.storage
      .from(FUNCTION_FOLLOWS_FORM.formUploadBucket)
      .createSignedUrl(path, 60);
    if (signError || !data?.signedUrl) {
      setError(signError?.message || 'Could not open file');
      window.scrollTo(0, 0);
      return;
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  };

  // ─── Function Follows Form: set stage status (form_data.progress) ───────────

  const [savingStage, setSavingStage] = useState<string | null>(null);

  // ─── Function Follows Form: record a payment when the fee stage is approved ─

  type Accommodation = keyof typeof FFF_FEES_MINOR;
  const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const [paymentFor, setPaymentFor] = useState<UnifiedRegistration | null>(null);
  const [paymentForm, setPaymentForm] = useState({
    accommodation: 'with' as Accommodation,
    amount: '',
    method: 'upi',
    reference: '',
    paidAt: today(),
    gatewayFee: '',
    tax: '',
  });
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [savingPayment, setSavingPayment] = useState(false);

  // The Architecture of Play fee depends on the registration and on the tier of the payment date.
  const aopFee = (reg: UnifiedRegistration, date: string) => {
    if (!reg.aop) return null;
    const paidAt = new Date(`${date}T00:00:00`);
    if (Number.isNaN(paidAt.getTime())) return null;
    try {
      const fee = architectureOfPlay.getBaseFee(reg.aop, paidAt);
      return { ...fee, amount: fee.amountMinor / 100 };
    } catch {
      return null; // incomplete form data: the admin types the amount
    }
  };

  const openPaymentForm = (reg: UnifiedRegistration) => {
    const saved = reg.application?.stored.form?.accommodation;
    const accommodation: Accommodation = saved === 'without' ? 'without' : 'with';
    setPaymentForm({
      accommodation,
      amount: String(reg.aop ? aopFee(reg, today())?.amount ?? '' : FFF_FEES_MINOR[accommodation] / 100),
      method: 'upi',
      reference: '',
      paidAt: today(),
      gatewayFee: '',
      tax: '',
    });
    setPaymentError(null);
    setPaymentFor(reg);
  };

  const submitPayment = async () => {
    if (!paymentFor) return;
    setSavingPayment(true);
    setPaymentError(null);
    try {
      const res = await fetch('/api/v3/admin/manual-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          registration_id: paymentFor.id,
          options: { accommodation: paymentForm.accommodation },
          amount: paymentForm.amount,
          method: paymentForm.method,
          reference: paymentForm.reference,
          // Local midnight of the chosen day.
          paid_at: new Date(`${paymentForm.paidAt}T00:00:00`).toISOString(),
          gateway_fee: paymentForm.gatewayFee,
          tax: paymentForm.tax,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Failed to record the payment');
      if (body.warning) setError(body.warning);

      const id = paymentFor.id;
      setRegistrations(prev => prev.map(r => {
        if (r.id !== id) return r;
        if (!r.application) return { ...r, paid: true, aop: body.form_data ?? r.aop };
        const stored = body.form_data ?? {
          ...r.application.stored,
          progress: { ...(r.application.stored.progress ?? {}), [FUNCTION_FOLLOWS_FORM.paymentStage]: 'approved' },
        };
        return {
          ...r,
          paid: true,
          application: {
            ...r.application,
            stored,
            details: {
              ...r.application.details,
              accommodation: `${FFF_ACCOMMODATION_LABELS[paymentForm.accommodation]} (paid)`,
            },
          },
        };
      }));
      setPaymentFor(null);
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : 'Failed to record the payment');
    } finally {
      setSavingPayment(false);
    }
  };

  const [editing, setEditing] = useState<UnifiedRegistration | null>(null);

  const [paymentEditing, setPaymentEditing] = useState<UnifiedRegistration | null>(null);

  const applyEdit = (formData: Record<string, any>, teamId: string) => {
    const id = editing?.id;
    setRegistrations(prev => prev.map(r => r.id === id
      ? {
          ...r,
          team_id: teamId,
          group: formData.group || '',
          category: formData.category || '',
          team_type: formData.team_type || '',
          country: formData.country || '',
          members: toMembers(r.id, formData.members || []),
          aop: formData,
        }
      : r
    ));
    setEditing(null);
  };

  const setStageStatus = async (reg: UnifiedRegistration, stage: string, status: string) => {
    if (!reg.application) return;
    // Approving the fee stage = a payment was received: record it (this also marks the registration paid).
    if (stage === FUNCTION_FOLLOWS_FORM.paymentStage && status === 'approved' && !reg.paid) {
      openPaymentForm(reg);
      return;
    }
    const stored = reg.application.stored;
    // The LOR is mandatory from the final selection stage onwards.
    if (
      stage === FUNCTION_FOLLOWS_FORM.paymentAfterStage && status === 'approved' &&
      !stored.form?.lor_path &&
      !window.confirm('This applicant has not uploaded their Letter of Recommendation yet. Select them anyway? (This opens fee payment.)')
    ) return;
    const nextStored = { ...stored, progress: { ...(stored.progress || {}), [stage]: status } };
    setSavingStage(`${reg.id}:${stage}`);
    setError(null);
    const { error: updateError } = await supabase
      .from('registrations_v3')
      .update({ form_data: nextStored })
      .eq('id', reg.id);
    setSavingStage(null);
    if (updateError) {
      setError(updateError.message);
      window.scrollTo(0, 0);
      return;
    }
    setRegistrations(prev =>
      prev.map(r => (r.id === reg.id && r.application ? { ...r, application: { ...r.application, stored: nextStored } } : r))
    );
  };

  // ─── Event change handler ─────────────────────────────────────────────────

  const handleEventChange = (eventId: string) => {
    setSelectedEventId(eventId);
    fetchRegistrations(eventId);
  };

  // ─── Filtering & Sorting ──────────────────────────────────────────────────

  const filteredRegistrations = registrations.filter(reg => {
    if (filterPaid === 'paid' && !reg.paid) return false;
    if (filterPaid === 'unpaid' && reg.paid) return false;
    if (filterGroup !== 'all' && reg.group !== filterGroup) return false;
    if (filterCategory !== 'all' && reg.category !== filterCategory) return false;
    if (filterTeamType !== 'all' && reg.team_type !== filterTeamType) return false;

    if (filterCountry !== 'all' && reg.country) {
      const isIndian = reg.country.toLowerCase() === 'india';
      if (filterCountry === 'india' && !isIndian) return false;
      if (filterCountry === 'international' && isIndian) return false;
    }

    return true;
  }).sort((a, b) => {
    if (sortBy === 'time') {
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    } else {
      const instA = a.user_info?.institute || a.members?.[0]?.institute || '';
      const instB = b.user_info?.institute || b.members?.[0]?.institute || '';
      return instA.localeCompare(instB);
    }
  });

  // Check which filters are applicable based on loaded data
  const hasGroups = registrations.some(r => r.group);
  const hasCategories = registrations.some(r => r.category);
  const hasTeamTypes = registrations.some(r => r.team_type);
  const hasCountries = registrations.some(r => r.country);

  useEffect(() => {
    fetchEvents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── Main View ────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-[#EDEBDF] p-4 md:p-8">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="flex flex-col gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-bold text-[#1A1A1A] tracking-tight">Registrations</h1>
            <p className="text-[#6B6B6B] mt-1 text-sm">
              {selectedEventId === 'all' && registrations.length === 0
                ? 'Select an event to view registrations'
                : `Total: ${filteredRegistrations.length} / ${registrations.length} · Paid: ${filteredRegistrations.filter(r => r.paid).length} · Unpaid: ${filteredRegistrations.filter(r => !r.paid).length}`
              }
            </p>
          </div>

          {/* Event Selector */}
          <div className="flex items-center gap-2">
            {loadingEvents ? (
              <div className="flex items-center px-4 py-2 text-sm text-[#8B8B8B]">
                <span className="w-4 h-4 border-2 border-[#2C5F5F] border-t-transparent rounded-full animate-spin mr-2" />
                Loading events…
              </div>
            ) : (
              <select
                value={selectedEventId}
                onChange={(e) => handleEventChange(e.target.value)}
                className="px-4 py-2.5 bg-white border border-[#D0CEC2] rounded-xl text-sm font-semibold text-[#1A1A1A] outline-none focus:border-[#2C5F5F] shadow-sm appearance-none min-w-[200px]"
              >
                <option value="all">All Events</option>
                {events.map(event => (
                  <option key={event.id} value={event.id}>
                    {event.title}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Filters — only show when we have data */}
          {registrations.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="px-3 py-2 bg-white border border-[#D0CEC2] rounded-lg text-sm font-medium text-[#1A1A1A] outline-none focus:border-[#2C5F5F] shadow-sm appearance-none"
              >
                <option value="time">Sort: Time</option>
                <option value="institute">Sort: Institute</option>
              </select>

              <select
                value={filterPaid}
                onChange={(e) => setFilterPaid(e.target.value as any)}
                className="px-3 py-2 bg-white border border-[#D0CEC2] rounded-lg text-sm font-medium text-[#1A1A1A] outline-none focus:border-[#2C5F5F] shadow-sm appearance-none"
              >
                <option value="all">Status: All</option>
                <option value="paid">Status: Paid</option>
                <option value="unpaid">Status: Unpaid</option>
              </select>

              {hasGroups && (
                <select
                  value={filterGroup}
                  onChange={(e) => setFilterGroup(e.target.value as any)}
                  className="px-3 py-2 bg-white border border-[#D0CEC2] rounded-lg text-sm font-medium text-[#1A1A1A] outline-none focus:border-[#2C5F5F] shadow-sm appearance-none"
                >
                  <option value="all">Group: All</option>
                  <option value="A">Group: A</option>
                  <option value="B">Group: B</option>
                </select>
              )}

              {hasCategories && (
                <select
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value as any)}
                  className="px-3 py-2 bg-white border border-[#D0CEC2] rounded-lg text-sm font-medium text-[#1A1A1A] outline-none focus:border-[#2C5F5F] shadow-sm appearance-none"
                >
                  <option value="all">Category: All</option>
                  <option value="1">Category: 1</option>
                  <option value="2">Category: 2</option>
                </select>
              )}

              {hasTeamTypes && (
                <select
                  value={filterTeamType}
                  onChange={(e) => setFilterTeamType(e.target.value as any)}
                  className="px-3 py-2 bg-white border border-[#D0CEC2] rounded-lg text-sm font-medium text-[#1A1A1A] outline-none focus:border-[#2C5F5F] shadow-sm appearance-none"
                >
                  <option value="all">Type: All</option>
                  <option value="solo">Type: Solo</option>
                  <option value="group">Type: Group</option>
                </select>
              )}

              {hasCountries && (
                <select
                  value={filterCountry}
                  onChange={(e) => setFilterCountry(e.target.value as any)}
                  className="px-3 py-2 bg-white border border-[#D0CEC2] rounded-lg text-sm font-medium text-[#1A1A1A] outline-none focus:border-[#2C5F5F] shadow-sm appearance-none"
                >
                  <option value="all">Region: All</option>
                  <option value="india">Indian</option>
                  <option value="international">International</option>
                </select>
              )}
            </div>
          )}
        </div>

        {error && (
          <div className="mb-6 p-4 bg-[#C85D3E]/10 border border-[#C85D3E]/30 rounded-xl text-[#C85D3E]">
            {error}
          </div>
        )}

        {/* Data List */}
        {loading ? (
          <div className="flex justify-center items-center py-20">
            <div className="w-8 h-8 border-4 border-[#2C5F5F] border-t-transparent rounded-full animate-spin" />
          </div>
        ) : registrations.length === 0 && selectedEventId !== 'all' ? (
          <div className="text-center py-16 bg-[#F8F7F2] rounded-2xl border border-[#D0CEC2]">
            <p className="text-[#6B6B6B]">No registrations found for this event.</p>
          </div>
        ) : registrations.length === 0 ? (
          <div className="text-center py-16 bg-[#F8F7F2] rounded-2xl border border-[#D0CEC2]">
            <div className="w-14 h-14 rounded-full bg-[#E5E3D7] flex items-center justify-center mx-auto mb-4">
              <svg className="w-7 h-7 text-[#8B8B8B]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
            </div>
            <p className="text-[#6B6B6B] font-medium">Select an event above to view registrations</p>
            <p className="text-[#8B8B8B] text-sm mt-1">or click &quot;All Events&quot; to see everything</p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredRegistrations.map((reg) => (
              <div key={`${reg.source}-${reg.id}`} className="bg-[#F8F7F2] rounded-2xl border border-[#D0CEC2] overflow-hidden">
                {/* Registration Header */}
                <div className="p-5 border-b border-[#E5E3D7] flex flex-wrap gap-4 items-start justify-between bg-white/50">
                  <div>
                    <div className="font-mono font-bold text-lg text-[#1A1A1A]">
                      {reg.team_id || <span className="text-[#8B8B8B] italic">No Team ID</span>}
                    </div>
                    <div className="text-sm text-[#6B6B6B] mt-1 space-x-2 flex flex-wrap gap-1">
                      {/* Event name badge */}
                      {selectedEventId === 'all' && (
                        <span className="inline-block bg-[#2C5F5F]/10 text-[#2C5F5F] px-2 py-0.5 rounded text-xs font-semibold">
                          {reg.event_title}
                        </span>
                      )}
                      {reg.group && (
                        <span className="inline-block bg-[#E5E3D7] px-2 py-0.5 rounded text-xs font-semibold">Group {reg.group}</span>
                      )}
                      {reg.category && (
                        <span className="inline-block bg-[#E5E3D7] px-2 py-0.5 rounded text-xs font-semibold">Cat {reg.category}</span>
                      )}
                      {reg.team_type && (
                        <span className="inline-block bg-[#E5E3D7] px-2 py-0.5 rounded text-xs font-semibold capitalize">{reg.team_type}</span>
                      )}
                      {reg.country && (
                        <span className="inline-block bg-[#E5E3D7] px-2 py-0.5 rounded text-xs font-semibold">{reg.country}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {reg.application && reg.paid && (
                        <button
                          onClick={() => setPaymentToRemove(reg)}
                          className="px-3 py-1 bg-white border border-[#D97757] text-[#C04B2B] rounded-full text-xs font-bold hover:bg-[#D97757] hover:text-white transition-colors"
                          title="Remove the recorded payment"
                        >
                          REMOVE PAYMENT
                        </button>
                      )}
                      {reg.aop && (
                        <button
                          onClick={() => setEditing(reg)}
                          className="px-3 py-1 bg-white border border-[#2C5F5F] text-[#2C5F5F] rounded-full text-xs font-bold hover:bg-[#2C5F5F] hover:text-white transition-colors"
                          title="Edit registration details"
                        >
                          EDIT
                        </button>
                      )}
                      {reg.aop && reg.paid && (
                        <button
                          onClick={() => setPaymentEditing(reg)}
                          className="px-3 py-1 bg-white border border-[#2D5F4F] text-[#2D5F4F] rounded-full text-xs font-bold hover:bg-[#2D5F4F] hover:text-white transition-colors"
                          title="View and edit payment details"
                        >
                          PAYMENT
                        </button>
                      )}
                      {reg.aop && !reg.paid && (
                        <button
                          onClick={() => openPaymentForm(reg)}
                          className="px-3 py-1 bg-white border border-[#2D5F4F] text-[#2D5F4F] rounded-full text-xs font-bold hover:bg-[#2D5F4F] hover:text-white transition-colors"
                          title="Record a payment and mark as paid"
                        >
                          MARK PAID
                        </button>
                      )}
                      {(!reg.paid || reg.application) && (
                        <button
                          onClick={() => setRegistrationToDelete(reg)}
                          className="px-3 py-1 bg-white border border-[#C85D3E] text-[#C85D3E] rounded-full text-xs font-bold hover:bg-[#C85D3E] hover:text-white transition-colors"
                          title={reg.application ? 'Delete application' : 'Delete unpaid registration'}
                        >
                          DELETE
                        </button>
                      )}
                      <span className={`px-3 py-1 rounded-full text-xs font-bold tracking-wide ${
                        reg.paid
                          ? 'bg-[#2D5F4F]/10 text-[#2D5F4F] border border-[#2D5F4F]/20'
                          : 'bg-[#C85D3E]/10 text-[#C85D3E] border border-[#C85D3E]/20'
                      }`}>
                        {reg.paid ? 'PAID' : 'UNPAID'}
                      </span>
                    </div>
                    <span className="text-xs text-[#8B8B8B]">
                      {new Date(reg.created_at).toLocaleString()}
                    </span>
                  </div>
                </div>

                {/* Submitter Info */}
                {reg.user_info && (
                  <div className="bg-[#E5E3D7]/30 px-5 py-3 border-b border-[#E5E3D7] text-sm">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4 text-[#6B6B6B]">
                      <div className="flex items-center gap-1.5 font-medium text-[#1A1A1A]">
                        <svg className="w-4 h-4 text-[#2C5F5F] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                        </svg>
                        <span className="truncate" title={reg.user_info.name}>By: {reg.user_info.name}</span>
                      </div>
                      <div className="hidden sm:block text-[#D0CEC2]">•</div>
                      <div>Role: <span className="capitalize">{reg.user_info.role}</span></div>

                      {reg.user_info.institute && (
                        <>
                          <div className="hidden sm:block text-[#D0CEC2]">•</div>
                          <div className="truncate" title={reg.user_info.institute}>Institute: {reg.user_info.institute}</div>
                        </>
                      )}

                      {(reg.user_info.academic_year || reg.user_info.academic_level) && (
                        <>
                          <div className="hidden sm:block text-[#D0CEC2]">•</div>
                          <div>
                            {reg.user_info.academic_level && <span className="capitalize mr-1">{reg.user_info.academic_level}</span>}
                            {reg.user_info.academic_year && `Year ${reg.user_info.academic_year}`}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* Lens Trophy participant */}
                {reg.lens && (
                  <div className="p-5">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-xs font-bold uppercase tracking-widest text-[#2C5F5F]">Participant</h3>
                      <span className="px-2.5 py-1 bg-[#2C5F5F]/10 text-[#2C5F5F] rounded-full text-xs font-bold">
                        {reg.lens.purchased} images paid
                        {reg.lens.purchased === 0 && ` (selected ${reg.lens.firstOrderImages})`}
                      </span>
                    </div>
                    <div className="bg-white p-3 rounded-xl border border-[#E5E3D7] text-sm grid gap-1 sm:grid-cols-2">
                      <div><span className="text-[#8B8B8B]">Name: </span>{reg.lens.name}</div>
                      <div className="truncate" title={reg.lens.email}><span className="text-[#8B8B8B]">Email: </span>{reg.lens.email}</div>
                      <div><span className="text-[#8B8B8B]">WhatsApp: </span>{reg.lens.whatsapp}</div>
                      <div><span className="text-[#8B8B8B]">Instagram: </span>{reg.lens.instagram ? `@${reg.lens.instagram}` : '—'}</div>
                      <div><span className="text-[#8B8B8B]">Country: </span>{reg.lens.country}</div>
                      <div className="sm:col-span-2">
                        <span className="text-[#8B8B8B]">Paid images: </span>
                        {MR_LENS_TROPHY.categories.map(c => `${c.label} ${reg.lens!.byCategory[c.key] ?? 0}`).join(' · ')}
                      </div>
                    </div>
                  </div>
                )}

                {/* Function Follows Form application */}
                {reg.application && (
                  <div className="p-5">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-xs font-bold uppercase tracking-widest text-[#2C5F5F]">Application</h3>
                      {reg.application.lorPath ? (
                        <button
                          onClick={() => openPrivateFile(reg.application!.lorPath!)}
                          className="px-2 py-1 bg-[#2C5F5F]/10 text-[#2C5F5F] hover:bg-[#2C5F5F] hover:text-white rounded text-xs font-bold transition-colors"
                        >
                          View LOR
                        </button>
                      ) : (
                        <span className="text-xs text-[#8B8B8B] italic">No LOR uploaded</span>
                      )}
                    </div>
                    <dl className="mb-4 grid gap-x-6 gap-y-1 sm:grid-cols-2 text-sm">
                      {([
                        ['Name', reg.application.details.name],
                        ['Email', reg.application.details.email],
                        ['WhatsApp', reg.application.details.whatsapp],
                        ['Academic year', reg.application.details.academicYear],
                        ['College', reg.application.details.college],
                        ['Accommodation', reg.application.details.accommodation],
                      ] as const).map(([k, v]) => (
                        <div key={k} className="flex gap-2">
                          <dt className="text-[#6B6B6B]">{k}:</dt>
                          <dd className="font-medium text-[#1A1A1A] break-all">{v || <span className="italic text-[#8B8B8B]">—</span>}</dd>
                        </div>
                      ))}
                    </dl>
                    {/* Status per stage */}
                    <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                      {FUNCTION_FOLLOWS_FORM.progressStages.map((stage, i, stages) => {
                        const progress = reg.application!.stored.progress ?? {};
                        const current = progress[stage] || 'pending';
                        // A stage can only be changed once the previous one is approved.
                        const prev = i > 0 ? stages[i - 1] : null;
                        // A paid registration's fee stage is fixed (it reflects a recorded payment).
                        const blocked =
                          (!!prev && progress[prev] !== 'approved') ||
                          (stage === FUNCTION_FOLLOWS_FORM.paymentStage && reg.paid);
                        return (
                          <label
                            key={stage}
                            className={`bg-white rounded-xl border border-[#E5E3D7] p-2.5 text-xs ${blocked ? 'opacity-60' : ''}`}
                            title={
                              blocked
                                ? reg.paid && stage === FUNCTION_FOLLOWS_FORM.paymentStage
                                  ? 'Payment recorded'
                                  : `Approve ${prev!.replace('_', ' ')} first`
                                : undefined
                            }
                          >
                            <span className="block font-semibold text-[#1A1A1A] mb-1 capitalize">{stage.replace('_', ' ')}</span>
                            <select
                              value={current}
                              disabled={blocked || savingStage === `${reg.id}:${stage}`}
                              onChange={(e) => setStageStatus(reg, stage, e.target.value)}
                              className="w-full px-2 py-1.5 bg-[#F8F7F2] border border-[#D0CEC2] rounded-lg text-xs font-medium outline-none focus:border-[#2C5F5F] disabled:opacity-50"
                            >
                              <option value="pending">Pending</option>
                              <option value="in_progress">In progress</option>
                              <option value="approved">Approved</option>
                              <option value="rejected">Rejected</option>
                            </select>
                          </label>
                        );
                      })}
                    </div>

                    {reg.application.documents.length > 0 && (
                      <div className="mb-4">
                        <p className="text-xs font-bold uppercase tracking-widest text-[#2C5F5F] mb-2">
                          Documents &amp; Undertakings ({reg.application.documents.length})
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {reg.application.documents.map(d => (
                            <button
                              key={d.path}
                              onClick={() => openPrivateFile(d.path)}
                              title={d.name}
                              className="max-w-[16rem] truncate px-2.5 py-1.5 bg-white border border-[#E5E3D7] hover:border-[#2C5F5F] rounded-lg text-xs font-medium text-[#1A1A1A] transition-colors"
                            >
                              {d.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="space-y-2">
                      {FFF_QUESTION_KEYS.map((key, i) => (
                        <details key={key} className="bg-white rounded-xl border border-[#E5E3D7] text-sm">
                          <summary className="cursor-pointer px-3 py-2.5 font-semibold text-[#1A1A1A]">
                            <span className="font-mono text-[#2C5F5F] mr-2">{String(i + 1).padStart(2, '0')}.</span>
                            {FFF_QUESTIONS[key]}
                          </summary>
                          <p className="px-3 pb-3 text-[#4B4B4B] whitespace-pre-wrap leading-relaxed">
                            {reg.application!.answers[key] || <span className="italic text-[#8B8B8B]">No answer</span>}
                          </p>
                        </details>
                      ))}
                    </div>
                  </div>
                )}

                {/* Members List */}
                {!reg.application && !reg.lens && (
                <div className="p-5">
                  <h3 className="text-xs font-bold uppercase tracking-widest text-[#2C5F5F] mb-3">
                    {reg.source === 'v2' ? 'Participant' : `Members (${reg.members?.length || 0})`}
                  </h3>

                  {reg.members && reg.members.length > 0 ? (
                    <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                      {reg.members.map((member, i) => (
                        <div key={member.id} className="bg-white p-3 rounded-xl border border-[#E5E3D7] text-sm">
                          <div className="font-semibold text-[#1A1A1A] mb-1 flex justify-between">
                            <span>{member.name}</span>
                            {reg.source !== 'v2' && (
                              <span className="text-[#8B8B8B] text-xs font-normal">#{i+1}</span>
                            )}
                          </div>
                          <div className="text-[#6B6B6B] truncate" title={member.email}>{member.email}</div>
                          {member.phone && <div className="text-[#6B6B6B]">{member.phone}</div>}
                          <div className="text-[#8B8B8B] mt-1.5 pt-1.5 border-t border-[#F0EFE6] text-xs flex items-center justify-between">
                            <span className="truncate pr-2" title={member.institute}>
                              {member.institute}
                              {member.academic_year && ` · ${reg.source === 'v2' ? 'Completion' : 'Yr'} ${member.academic_year}`}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {member.institute_id && (
                                <a
                                  href={member.institute_id}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2 py-1 bg-[#2C5F5F]/10 text-[#2C5F5F] hover:bg-[#2C5F5F] hover:text-white rounded text-xs font-bold transition-colors whitespace-nowrap"
                                  title="View College ID"
                                >
                                  View ID
                                </a>
                              )}
                              {reg.source === 'v2' && reg.document && (
                                <a
                                  href={reg.document}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2 py-1 bg-[#5F4B2C]/10 text-[#5F4B2C] hover:bg-[#5F4B2C] hover:text-white rounded text-xs font-bold transition-colors whitespace-nowrap"
                                  title="View Document"
                                >
                                  Doc
                                </a>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-sm text-[#8B8B8B] italic">No members added yet</div>
                  )}
                </div>
                )}
              </div>
            ))}

            {filteredRegistrations.length === 0 && registrations.length > 0 && (
              <div className="text-center py-10 bg-[#F8F7F2] rounded-2xl border border-[#D0CEC2]">
                <p className="text-[#6B6B6B]">No registrations found for the selected filters.</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Record payment (fee stage approved) */}
      {paymentFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1A1A1A]/60 backdrop-blur-sm">
          <div className="bg-[#F8F7F2] rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 shadow-2xl border border-[#D0CEC2]">
            <h3 className="text-xl font-bold text-[#1A1A1A] mb-1">Record Payment</h3>
            <p className="text-sm text-[#6B6B6B] mb-5">
              {paymentFor.application?.details.name || paymentFor.members[0]?.name || paymentFor.user_info?.name || 'Applicant'} · {paymentFor.team_id}
              <br />
              Saving adds a captured payment and marks the registration as paid{paymentFor.application ? ', approving the fee stage' : ''}.
            </p>

            {paymentError && (
              <div className="mb-4 p-3 bg-[#C85D3E]/10 border border-[#C85D3E]/30 rounded-xl text-sm text-[#C85D3E]">{paymentError}</div>
            )}

            <div className="space-y-4 text-sm">
              {paymentFor.application && (
                <div>
                  <span className="block font-semibold text-[#1A1A1A] mb-1.5">Accommodation</span>
                  <div className="grid grid-cols-2 gap-2">
                    {(Object.keys(FFF_FEES_MINOR) as Accommodation[]).map(a => (
                      <button
                        key={a}
                        type="button"
                        onClick={() => setPaymentForm(f => ({ ...f, accommodation: a, amount: String(FFF_FEES_MINOR[a] / 100) }))}
                        className={`px-3 py-2 rounded-xl border text-left ${
                          paymentForm.accommodation === a ? 'border-[#2C5F5F] bg-[#2C5F5F]/5 ring-2 ring-[#2C5F5F]/15' : 'border-[#D0CEC2] bg-white'
                        }`}
                      >
                        <span className="block font-semibold text-[#1A1A1A]">{FFF_ACCOMMODATION_LABELS[a]}</span>
                        <span className="text-xs text-[#6B6B6B]">Fee ₹{(FFF_FEES_MINOR[a] / 100).toLocaleString('en-IN')}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {paymentFor.aop && (() => {
                const fee = aopFee(paymentFor, paymentForm.paidAt);
                return fee && (
                  <p className="p-3 bg-white border border-[#E5E3D7] rounded-xl text-[#6B6B6B]">
                    Fee on the payment date: <span className="font-semibold text-[#1A1A1A]">{fee.currency} {fee.amount.toLocaleString('en-IN')}</span> · {fee.badge}
                  </p>
                );
              })()}

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="block font-semibold text-[#1A1A1A] mb-1.5">Amount received ({paymentFor.aop && aopFee(paymentFor, paymentForm.paidAt)?.currency === 'USD' ? '$' : '₹'})</span>
                  <input type="number" min="1" step="0.01" value={paymentForm.amount}
                    onChange={e => setPaymentForm(f => ({ ...f, amount: e.target.value }))}
                    className="w-full px-3 py-2 bg-white border border-[#D0CEC2] rounded-xl outline-none focus:border-[#2C5F5F]" />
                </label>
                <label className="block">
                  <span className="block font-semibold text-[#1A1A1A] mb-1.5">Payment date</span>
                  <input type="date" max={today()} value={paymentForm.paidAt}
                    onChange={e => setPaymentForm(f => ({
                      ...f,
                      paidAt: e.target.value,
                      amount: String(aopFee(paymentFor, e.target.value)?.amount ?? f.amount),
                    }))}
                    className="w-full px-3 py-2 bg-white border border-[#D0CEC2] rounded-xl outline-none focus:border-[#2C5F5F]" />
                </label>
              </div>

              <label className="block">
                <span className="block font-semibold text-[#1A1A1A] mb-1.5">Method</span>
                <select value={paymentForm.method}
                  onChange={e => setPaymentForm(f => ({ ...f, method: e.target.value }))}
                  className="w-full px-3 py-2 bg-white border border-[#D0CEC2] rounded-xl outline-none focus:border-[#2C5F5F]">
                  {MANUAL_PAYMENT_METHODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </label>

              <label className="block">
                <span className="block font-semibold text-[#1A1A1A] mb-1.5">
                  Transaction / reference ID <span className="font-normal text-[#8B8B8B]">(optional)</span>
                </span>
                <input type="text" value={paymentForm.reference} placeholder="UTR, Razorpay payment ID, cheque no…"
                  onChange={e => setPaymentForm(f => ({ ...f, reference: e.target.value }))}
                  className="w-full px-3 py-2 bg-white border border-[#D0CEC2] rounded-xl outline-none focus:border-[#2C5F5F]" />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="block font-semibold text-[#1A1A1A] mb-1.5">
                    Gateway fee ({paymentFor.aop && aopFee(paymentFor, paymentForm.paidAt)?.currency === 'USD' ? '$' : '₹'}) <span className="font-normal text-[#8B8B8B]">(optional)</span>
                  </span>
                  <input type="number" min="0" step="0.01" value={paymentForm.gatewayFee}
                    onChange={e => setPaymentForm(f => ({ ...f, gatewayFee: e.target.value }))}
                    className="w-full px-3 py-2 bg-white border border-[#D0CEC2] rounded-xl outline-none focus:border-[#2C5F5F]" />
                </label>
                <label className="block">
                  <span className="block font-semibold text-[#1A1A1A] mb-1.5">
                    GST on fee ({paymentFor.aop && aopFee(paymentFor, paymentForm.paidAt)?.currency === 'USD' ? '$' : '₹'}) <span className="font-normal text-[#8B8B8B]">(optional)</span>
                  </span>
                  <input type="number" min="0" step="0.01" value={paymentForm.tax}
                    onChange={e => setPaymentForm(f => ({ ...f, tax: e.target.value }))}
                    className="w-full px-3 py-2 bg-white border border-[#D0CEC2] rounded-xl outline-none focus:border-[#2C5F5F]" />
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => setPaymentFor(null)}
                disabled={savingPayment}
                className="px-5 py-2.5 rounded-xl text-sm font-semibold text-[#6B6B6B] bg-white border border-[#D0CEC2] hover:bg-[#F0EFE6] transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={submitPayment}
                disabled={savingPayment || !paymentForm.amount || Number(paymentForm.amount) <= 0}
                className="px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-[#2C5F5F] hover:bg-[#1A4D4D] transition-colors disabled:opacity-50 flex items-center gap-2"
              >
                {savingPayment && <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                Record Payment
              </button>
            </div>
          </div>
        </div>
      )}

      {editing?.aop && (
        <EditAopRegistration
          registrationId={editing.id}
          teamId={editing.team_id}
          paid={editing.paid}
          formData={editing.aop}
          onClose={() => setEditing(null)}
          onSaved={applyEdit}
        />
      )}

      {paymentEditing && (
        <EditAopPayment
          registrationId={paymentEditing.id}
          teamId={paymentEditing.team_id}
          currency={paymentEditing.country.toLowerCase() === 'india' ? 'INR' : 'USD'}
          onClose={() => setPaymentEditing(null)}
        />
      )}

      {/* Remove Payment Confirmation Modal */}
      {paymentToRemove && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1A1A1A]/60 backdrop-blur-sm">
          <div className="bg-[#F8F7F2] rounded-2xl w-full max-w-md p-6 shadow-2xl border border-[#D0CEC2]">
            <h3 className="text-xl font-bold text-[#1A1A1A] mb-2 flex items-center gap-2">
              <span className="w-8 h-8 rounded-full bg-[#D97757]/15 flex items-center justify-center text-[#C04B2B]">⚠</span>
              Remove Payment
            </h3>
            <p className="text-sm text-[#6B6B6B] mb-5 leading-relaxed">
              This permanently deletes the payment record for this registration, marks it as unpaid and sets
              the fee payment stage back to pending. Referral points earned from it are taken back.
              No refund is issued; do that separately if needed.
            </p>
            <div className="bg-white border border-[#E5E3D7] rounded-xl p-4 mb-6 text-sm">
              <div className="font-semibold text-[#1A1A1A] mb-1">
                Team ID: <span className="font-mono text-[#C04B2B]">{paymentToRemove.team_id || 'N/A'}</span>
              </div>
              <div className="text-[#6B6B6B]">
                Applicant: <span className="font-medium text-[#1A1A1A]">
                  {paymentToRemove.application?.details.name || paymentToRemove.user_info?.name || 'Unknown'}
                </span>
              </div>
            </div>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setPaymentToRemove(null)}
                disabled={isRemovingPayment}
                className="px-5 py-2.5 rounded-xl text-sm font-semibold text-[#6B6B6B] bg-white border border-[#D0CEC2] hover:bg-[#F0EFE6] transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={confirmRemovePayment}
                disabled={isRemovingPayment}
                className="px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-[#C85D3E] hover:bg-[#A94C31] transition-colors disabled:opacity-50 flex items-center gap-2"
              >
                {isRemovingPayment && <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                Remove Payment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {registrationToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1A1A1A]/60 backdrop-blur-sm">
          <div className="bg-[#F8F7F2] rounded-2xl w-full max-w-md p-6 shadow-2xl border border-[#D0CEC2]">
            <h3 className="text-xl font-bold text-[#1A1A1A] mb-2 flex items-center gap-2">
              <span className="w-8 h-8 rounded-full bg-[#C85D3E]/10 flex items-center justify-center text-[#C85D3E]">⚠</span>
              Confirm Deletion
            </h3>
            <p className="text-sm text-[#6B6B6B] mb-5 leading-relaxed">
              Are you sure you want to permanently delete this registration? All associated data will be removed.
              {registrationToDelete.application && (
                <> This includes the applicant&apos;s answers, LOR, uploaded documents and payment records. This cannot be undone.</>
              )}
            </p>
            {registrationToDelete.paid && (
              <p className="text-sm font-semibold text-[#C85D3E] mb-5 -mt-2">
                ⚠ This registration is PAID. Deleting it also deletes its payment record (no refund is issued).
              </p>
            )}

            <div className="bg-white border border-[#E5E3D7] rounded-xl p-4 mb-6">
              <div className="text-sm font-semibold text-[#1A1A1A] mb-1 flex items-center gap-2">
                Team ID: <span className="font-mono text-[#C85D3E]">{registrationToDelete.team_id || 'N/A'}</span>
              </div>
              <div className="text-sm text-[#6B6B6B] flex items-center gap-2">
                Registered By: <span className="font-medium text-[#1A1A1A]">{registrationToDelete.user_info?.name || 'Unknown User'}</span>
              </div>
              <div className="text-xs text-[#8B8B8B] mt-1">
                Event: {registrationToDelete.event_title}
              </div>
            </div>

            <div className="flex justify-end gap-3">
              <button
                onClick={() => setRegistrationToDelete(null)}
                disabled={isDeleting}
                className="px-5 py-2.5 rounded-xl text-sm font-semibold text-[#6B6B6B] bg-white border border-[#D0CEC2] hover:bg-[#F0EFE6] transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                disabled={isDeleting}
                className="px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-[#C85D3E] hover:bg-[#A94C31] shadow-lg shadow-[#C85D3E]/20 transition-all disabled:opacity-50 flex items-center gap-2"
              >
                {isDeleting ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    Deleting...
                  </>
                ) : 'Delete Registration'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
