/**
 * YARA — Bilingual (English & Tamil) Live Queue Assistant Engine
 * Rules:
 *  - Answers ONLY from live queue/dashboard data passed in.
 *  - Patients see only their own token status & doctor availability.
 *  - No medical advice or diagnosis; urgent symptoms -> alert staff immediately.
 *  - Always states waiting times are approximate.
 */

export function detectTamil(text) {
  return /[\u0B80-\u0BFF]/.test(String(text || ''));
}

function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[?!.,'"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasAny(text, keywords) {
  return keywords.some((kw) => text.includes(kw));
}

function formatTimeShort(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function translateAvailability(avail, isTamil) {
  if (!isTamil) {
    if (avail === 'on break') return 'on break';
    if (avail === 'shift over') return 'shift over';
    return 'available';
  }
  if (avail === 'on break') return 'இடைவேளையில் உள்ளார்';
  if (avail === 'shift over') return 'ஷிப்ட் முடிந்தது';
  return 'ஆலோசனைக்கு தயாராக உள்ளார்';
}

const MEDICAL_KEYWORDS = [
  'pain',
  'chest',
  'breath',
  'bleed',
  'fever',
  'dizzy',
  'faint',
  'vomit',
  'medicine',
  'tablet',
  'pill',
  'dose',
  'diagnos',
  'symptom',
  'treat',
  'prescription',
  'cure',
  'unconscious',
  'heart attack',
  'stroke',
  'வலி',
  'நெஞ்சு',
  'மூச்சு',
  'ரத்தம்',
  'காய்ச்சல்',
  'மயக்கம்',
  'வாந்தி',
  'மருந்து',
  'மாத்திரை',
  'சிகிச்சை',
  'நோய்'
];

export function askYara({
  query,
  role,
  lang = 'en',
  patientData = null,
  doctorData = null
}) {
  const raw = String(query || '').trim();
  const isTamil = lang === 'ta' || detectTamil(raw);
  const q = normalize(raw);

  // 1. Strict Medical Advice / Urgent Symptom Guard
  if (hasAny(q, MEDICAL_KEYWORDS)) {
    return {
      pose: 'announcing',
      text: isTamil
        ? 'நான் மருத்துவ ஆலோசனையோ நோய் கண்டறிதலோ வழங்க முடியாது. உங்களுக்கு அவசர அறிகுறிகள் அல்லது வலி இருந்தால், உடனடியாக அருகிலுள்ள மருத்துவமனை ஊழியர்கள் அல்லது அவசர உதவி மையத்திற்கு தெரிவிக்கவும்.'
        : 'I cannot provide medical advice or diagnosis. If you are experiencing urgent symptoms, please alert hospital staff or the emergency desk immediately.'
    };
  }

  // 2. Greeting
  if (
    hasAny(q, ['hello', 'hi ', 'hey', 'vanakkam', 'வணக்கம்', 'நன்றி', 'thanks', 'thank you']) ||
    q === 'hi'
  ) {
    return {
      pose: 'waving',
      text: isTamil
        ? 'வணக்கம்! நான் YARA, உங்கள் VarisaiX நேரலை வரிசை உதவியாளர். உங்கள் டோக்கன், காத்திருப்பு நேரம் அல்லது மருத்துவர் விவரங்களைக் கேளுங்கள்.'
        : 'Hello! I am YARA, your VarisaiX live queue guide. Ask me about your token, wait time, or doctor availability.'
    };
  }

  // ============================================================
  // PATIENT MODE (strictly scoped to own token & doctor status)
  // ============================================================
  if (role === 'patient') {
    const status = patientData?.status || null;
    const tokenInfo = status?.tokenInfo || null;
    const activePass = patientData?.activePass || null;

    // Block doctor-only / other-patient queries
    if (
      hasAny(q, [
        'other patient',
        'patient list',
        'all patient',
        'inpatient',
        'ip patient',
        'who is next',
        'மற்ற நோயாளி',
        'அடுத்த நோயாளி யார்'
      ])
    ) {
      return {
        pose: 'guiding',
        text: isTamil
          ? 'தனியுரிமை காரணமாக, உங்கள் சொந்த டோக்கன் நிலை மற்றும் மருத்துவர் விவரங்களை மட்டுமே என்னால் பகிர முடியும்.'
          : 'For privacy, I can only share your own token status and your doctor’s availability — never other patients’ details.'
      };
    }

    // Q: How long should I wait?
    if (
      hasAny(q, [
        'how long',
        'wait',
        'time',
        'eta',
        'when',
        'neram',
        'evlo',
        'நேரம்',
        'காத்திருக்க',
        'எப்போது',
        'எவ்வளவு'
      ]) &&
      !hasAny(q, ['ahead', 'many', 'ethana', 'எத்தனை'])
    ) {
      if (!activePass || !tokenInfo || tokenInfo.status === 'not-found') {
        return {
          pose: 'guiding',
          text: isTamil
            ? 'உங்கள் நேரலை டோக்கன் தகவல் தற்போது இல்லை. தயவுசெய்து முதலில் டோக்கன் பதிவு செய்யவும்.'
            : 'Live wait data is unavailable because you do not have an active token yet. Please register for a token first.'
        };
      }
      if (tokenInfo.status === 'consulting') {
        return {
          pose: 'success',
          text: isTamil
            ? `இப்போது உங்கள் முறை! டோக்கன் ${tokenInfo.token} அழைக்கப்பட்டுள்ளது. ${status.roomNumber || 'ஆலோசனை அறை'}க்குச் செல்லவும்.`
            : `It is your turn now! Token ${tokenInfo.token} is currently being served. Please proceed to ${status.roomNumber || 'the consultation room'}.`
        };
      }
      if (tokenInfo.status === 'completed') {
        return {
          pose: 'success',
          text: isTamil
            ? `டோக்கன் ${tokenInfo.token}க்கான ஆலோசனை முடிந்துவிட்டது.`
            : `Your consultation for token ${tokenInfo.token} has already been completed.`
        };
      }
      const turnClock = formatTimeShort(tokenInfo.expectedTurnTime);
      const delayNote = tokenInfo.emergencyDelay
        ? isTamil
          ? ' அவசர நோயாளி முன்னுரிமை காரணமாக நேரம் சிறிது தாமதமாகியுள்ளது.'
          : ' Note: wait time was updated due to an emergency priority case.'
        : '';
      return {
        pose: tokenInfo.patientsAhead <= 2 ? 'announcing' : 'guiding',
        text: isTamil
          ? `உங்கள் டோக்கன் ${tokenInfo.token}-க்கு தோராயமாக ~${tokenInfo.estimatedWaitMinutes} நிமிடங்கள் காத்திருக்க வேண்டும்${turnClock ? ` (எதிர்பார்க்கப்படும் நேரம்: ${turnClock})` : ''}. காத்திருப்பு நேரம் தோராயமானது.${delayNote}`
          : `Your approximate waiting time for token ${tokenInfo.token} is about ${tokenInfo.estimatedWaitMinutes} minutes${turnClock ? ` (expected around ${turnClock})` : ''}. Waiting times are approximate.${delayNote}`
      };
    }

    // Q: How many patients are ahead of me?
    if (
      hasAny(q, [
        'ahead',
        'before me',
        'how many',
        'position',
        'ethana',
        'munnadi',
        'எத்தனை',
        'முன்னால்',
        'வரிசை'
      ])
    ) {
      if (!activePass || !tokenInfo || tokenInfo.status === 'not-found') {
        return {
          pose: 'guiding',
          text: isTamil
            ? 'உங்களுக்கு செயலில் உள்ள டோக்கன் இல்லை. உங்கள் வரிசை நிலையைப் பார்க்க முதலில் டோக்கன் பெறவும்.'
            : 'Live queue position is unavailable because no active token is linked yet.'
        };
      }
      if (tokenInfo.status === 'consulting') {
        return {
          pose: 'success',
          text: isTamil
            ? `உங்களுக்கு முன்னால் யாரும் இல்லை — இப்போது உங்கள் டோக்கன் (${tokenInfo.token}) அழைக்கப்பட்டுள்ளது!`
            : `There are 0 patients ahead of you — token ${tokenInfo.token} is being served right now!`
        };
      }
      return {
        pose: tokenInfo.patientsAhead <= 2 ? 'announcing' : 'guiding',
        text: isTamil
          ? `உங்கள் டோக்கன் ${tokenInfo.token}-க்கு முன்னால் ${tokenInfo.patientsAhead} பேர் காத்திருக்கிறார்கள். தோராய காத்திருப்பு நேரம் ~${tokenInfo.estimatedWaitMinutes} நிமிடங்கள் (தோராயமானது).`
          : `There are ${tokenInfo.patientsAhead} patient${tokenInfo.patientsAhead === 1 ? '' : 's'} ahead of your token (${tokenInfo.token}). Approximate wait: ~${tokenInfo.estimatedWaitMinutes} minutes.`
      };
    }

    // Q: What is the current token?
    if (
      hasAny(q, [
        'current token',
        'now serving',
        'running token',
        'token',
        'டோக்கன்',
        'தற்போதைய',
        'நடப்பு'
      ])
    ) {
      if (!status) {
        return {
          pose: 'guiding',
          text: isTamil
            ? 'தற்போதைய டோக்கன் தகவல் இப்போது கிடைக்கவில்லை.'
            : 'Live current token data is unavailable right now.'
        };
      }
      return {
        pose: 'guiding',
        text: isTamil
          ? `தற்போது நடைபெறும் டோக்கன்: ${status.currentToken}.${activePass ? ` உங்கள் டோக்கன்: ${activePass.token}.` : ''}`
          : `The current token being served is ${status.currentToken}.${activePass ? ` Your token is ${activePass.token}.` : ''}`
      };
    }

    // Q: Is my doctor available? Which room?
    if (
      hasAny(q, [
        'doctor',
        'available',
        'room',
        'shift',
        'where',
        'மருத்துவர்',
        'டாக்டர்',
        'அறை',
        'இருக்கிறாரா',
        'எங்கே'
      ])
    ) {
      if (!status) {
        return {
          pose: 'guiding',
          text: isTamil
            ? 'மருத்துவர் நேரலை தகவல் இப்போது கிடைக்கவில்லை.'
            : 'Doctor availability data is currently unavailable.'
        };
      }
      const availText = translateAvailability(status.availability, isTamil);
      const nextNote =
        status.availability === 'shift over' && status.nextDoctor?.name
          ? isTamil
            ? ` அடுத்த மருத்துவர்: ${status.nextDoctor.name} (${status.nextDoctor.shiftStart} – ${status.nextDoctor.shiftEnd}).`
            : ` Next doctor on duty: ${status.nextDoctor.name} (${status.nextDoctor.shiftStart} – ${status.nextDoctor.shiftEnd}).`
          : '';
      return {
        pose: status.availability === 'available' ? 'success' : 'guiding',
        text: isTamil
          ? `${status.doctorName} (${status.department}) தற்போது ${availText}. அறை எண்: ${status.roomNumber || 'Room 204'} (ஷிப்ட்: ${status.shiftStart} – ${status.shiftEnd}).${nextNote}`
          : `${status.doctorName} (${status.department}) is currently ${availText} in ${status.roomNumber || 'Room 204'} (Shift: ${status.shiftStart} – ${status.shiftEnd}).${nextNote}`
      };
    }

    return {
      pose: 'guiding',
      text: isTamil
        ? 'நீங்கள் கேட்கக்கூடியவை: "எவ்வளவு நேரம் காத்திருக்க வேண்டும்?", "எனக்கு முன்னால் எத்தனை பேர்?", "தற்போதைய டோக்கன் என்ன?", அல்லது "மருத்துவர் இருக்கிறாரா? எந்த அறை?"'
        : 'You can ask me: "How long should I wait?", "How many patients are ahead of me?", "What is the current token?", or "Is my doctor available? Which room?"'
    };
  }

  // ============================================================
  // DOCTOR MODE (login required — live dashboard data)
  // ============================================================
  if (role === 'doctor') {
    if (!doctorData) {
      return {
        pose: 'guiding',
        text: isTamil
          ? 'நேரலை டாஷ்போர்டு தகவல் இப்போது கிடைக்கவில்லை.'
          : 'Live dashboard data is currently unavailable.'
      };
    }

    const opQueue = doctorData.opQueue || [];
    const ipPatients = doctorData.ipPatients || [];
    const waitingList = opQueue.filter((t) => t.status === 'waiting');
    const consulting = opQueue.find((t) => t.status === 'consulting') || null;
    const completedCount = opQueue.filter((t) => t.status === 'completed').length;

    // Q: How many patients are waiting?
    if (
      hasAny(q, [
        'waiting',
        'queue',
        'ethana',
        'காத்திரு',
        'எத்தனை பேர்'
      ]) &&
      !hasAny(q, ['op', 'ip', 'inpatient', 'outpatient'])
    ) {
      return {
        pose: 'guiding',
        text: isTamil
          ? `தற்போது ${waitingList.length} வெளிநோயாளிகள் (OP) காத்திருக்கிறார்கள்.${consulting ? ` இப்போது டோக்கன் ${consulting.token} ஆலோசனையில் உள்ளது.` : ''}`
          : `There are currently ${waitingList.length} patient${waitingList.length === 1 ? '' : 's'} waiting.${consulting ? ` Token ${consulting.token} is currently consulting.` : ''}`
      };
    }

    // Q: Who is next?
    if (
      hasAny(q, ['who is next', 'next patient', 'next token', 'next', 'அடுத்த', 'யார்']) &&
      !hasAny(q, ['shift', 'duty', 'end', 'ஷிப்ட்', 'முடியும்'])
    ) {
      const nextToken = waitingList[0] || null;
      if (!nextToken) {
        return {
          pose: 'success',
          text: isTamil
            ? 'வரிசை காலியாக உள்ளது — காத்திருக்கும் நோயாளிகள் யாரும் இல்லை.'
            : 'The waiting queue is clear — there are no patients waiting next.'
        };
      }
      return {
        pose: nextToken.isEmergency ? 'announcing' : 'guiding',
        text: isTamil
          ? `அடுத்த டோக்கன்: ${nextToken.token}${nextToken.isEmergency ? ' (அவசர முன்னுரிமை)' : ''}${nextToken.patientName ? ` — ${nextToken.patientName}` : ''}.`
          : `Next in queue is token ${nextToken.token}${nextToken.isEmergency ? ' (Emergency Priority)' : ''}${nextToken.patientName ? ` — ${nextToken.patientName}` : ''}.`
      };
    }

    // Q: How many OP and IP patients do I have?
    if (
      hasAny(q, [
        'op',
        'ip',
        'inpatient',
        'outpatient',
        'count',
        'total',
        'உள்நோயாளி',
        'வெளிநோயாளி',
        'மொத்தம்'
      ])
    ) {
      const pendingIp = ipPatients.filter((p) =>
        Object.values(p.pendingTasks || {}).some(Boolean)
      ).length;
      return {
        pose: 'guiding',
        text: isTamil
          ? `உங்களிடம் மொத்தம் ${opQueue.length} OP நோயாளிகள் (${waitingList.length} காத்திருப்பு, ${consulting ? 1 : 0} ஆலோசனை, ${completedCount} முடிந்தது) மற்றும் ${ipPatients.length} IP உள்நோயாளிகள் (${pendingIp} நிலுவைப் பணிகளுடன்) உள்ளனர்.`
          : `You have ${opQueue.length} OP patients (${waitingList.length} waiting, ${consulting ? 1 : 0} consulting, ${completedCount} completed) and ${ipPatients.length} IP patients (${pendingIp} with pending tasks).`
      };
    }

    // Q: When does my shift end, and who is next on duty?
    if (
      hasAny(q, [
        'shift',
        'end',
        'duty',
        'handover',
        'next doctor',
        'ஷிப்ட்',
        'முடியும்',
        'அடுத்த டாக்டர்'
      ])
    ) {
      const nd = doctorData.nextDoctor;
      return {
        pose: 'guiding',
        text: isTamil
          ? `உங்கள் ஷிப்ட் ${doctorData.shiftEnd} மணிக்கு முடிகிறது (தற்போதைய நிலை: ${translateAvailability(doctorData.availability, true)}). அடுத்த பணியில் உள்ள மருத்துவர்: ${nd?.name || 'நியமிக்கப்படவில்லை'} (${nd?.shiftStart || '--:--'} – ${nd?.shiftEnd || '--:--'}).`
          : `Your shift ends at ${doctorData.shiftEnd} (current status: ${doctorData.availability}). Next doctor on duty: ${nd?.name || 'To be assigned'} (${nd?.shiftStart || '--:--'} – ${nd?.shiftEnd || '--:--'}).`
      };
    }

    // Q: Emergency alerts
    if (hasAny(q, ['alert', 'emergency', 'அவசர', 'எச்சரிக்கை'])) {
      const activeAlerts = (doctorData.alerts || []).filter((a) => !a.acknowledged);
      if (activeAlerts.length === 0) {
        return {
          pose: 'success',
          text: isTamil
            ? 'தற்போது நிலுவையில் உள்ள அவசர எச்சரிக்கைகள் எதுவும் இல்லை.'
            : 'There are no active unacknowledged emergency alerts right now.'
        };
      }
      const top = activeAlerts[0];
      return {
        pose: 'announcing',
        text: isTamil
          ? `${activeAlerts.length} அவசர எச்சரிக்கை உள்ளது: ${top.patient} (${top.location}) — ${top.priority}: ${top.note}`
          : `You have ${activeAlerts.length} active emergency alert${activeAlerts.length === 1 ? '' : 's'}: ${top.patient} at ${top.location} (${top.priority}) — ${top.note}`
      };
    }

    return {
      pose: 'guiding',
      text: isTamil
        ? 'நீங்கள் கேட்கக்கூடியவை: "எத்தனை நோயாளிகள் காத்திருக்கிறார்கள்?", "அடுத்தது யார்?", "OP மற்றும் IP நோயாளிகள் எத்தனை?", அல்லது "ஷிப்ட் எப்போது முடியும், அடுத்த டாக்டர் யார்?"'
        : 'You can ask me: "How many patients are waiting?", "Who is next?", "How many OP and IP patients do I have?", or "When does my shift end, and who is next on duty?"'
    };
  }

  return {
    pose: 'guiding',
    text: isTamil
      ? 'தற்போது நேரலை தகவல் கிடைக்கவில்லை.'
      : 'Live queue data is unavailable right now.'
  };
}
