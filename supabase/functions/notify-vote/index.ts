
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: cors });
  }

  try {
    const auth = req.headers.get('Authorization');

    if (!auth) {
      return new Response('Unauthorized', {
        status: 401,
        headers: cors,
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const userClient = createClient(
      supabaseUrl,
      anonKey,
      {
        global: {
          headers: {
            Authorization: auth,
          },
        },
      }
    );

    const {
      data: { user },
      error: userError,
    } = await userClient.auth.getUser();

    if (userError || !user) {
      return new Response('Unauthorized', {
        status: 401,
        headers: cors,
      });
    }

    const admin = createClient(
      supabaseUrl,
      serviceRoleKey
    );

    const { data: vote, error: voteError } = await admin
      .from('votes')
      .select(`
        created_at,
        couples(name, partner_one, partner_two),
        profiles(full_name, email)
      `)
      .eq('voter_id', user.id)
      .single();

    if (voteError || !vote) {
      return new Response('Vote not found', {
        status: 404,
        headers: cors,
      });
    }

    const couple: any = vote.couples;
    const voter: any = vote.profiles;

    const message = `
❄️ <b>NEW WINTER GALA VOTE</b>

👤 <b>Voter:</b> ${esc(voter?.full_name || 'Participant')}
📧 ${esc(voter?.email || '')}

💃 <b>Couple:</b> ${esc(couple?.name || 'Couple')}
✨ ${esc(couple?.partner_one || '')} &amp; ${esc(couple?.partner_two || '')}

🕒 ${new Date(vote.created_at).toLocaleString('en-GB', {
      timeZone: 'Asia/Tashkent',
    })}
`;

    await sendTelegram(message);

    return new Response(
      JSON.stringify({ ok: true }),
      {
        headers: {
          ...cors,
          'Content-Type': 'application/json',
        },
      }
    );

  } catch (error) {
    console.error(error);

    return new Response('Internal server error', {
      status: 500,
      headers: cors,
    });
  }
});

function esc(value: string) {
  return String(value).replace(/[&<>]/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
  }[char]!));
}

async function sendTelegram(message: string) {
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN');
  const chatId = Deno.env.get('TELEGRAM_CHAT_ID');

  if (!token || !chatId) {
    throw new Error('Telegram secrets are missing');
  }

  const response = await fetch(
    `https://api.telegram.org/bot${token}/sendMessage`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: 'HTML',
      }),
    }
  );

  if (!response.ok) {
    throw new Error('Telegram message could not be sent');
  }
}
