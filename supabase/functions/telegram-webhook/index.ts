
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
};

Deno.serve(async (req) => {
  try {
    const secret = Deno.env.get('TELEGRAM_WEBHOOK_SECRET');

    if (
      secret &&
      req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== secret
    ) {
      return new Response('Forbidden', { status: 403, headers: cors });
    }

    const update = await req.json();
    const msg = update.message;

    if (!msg?.text) return new Response('ok', { headers: cors });

    const token = Deno.env.get('TELEGRAM_BOT_TOKEN');
    const allowedChat = Deno.env.get('TELEGRAM_CHAT_ID');

    if (!token || !allowedChat) {
      throw new Error('Telegram secrets are missing');
    }

    if (String(msg.chat.id) !== String(allowedChat)) {
      return new Response('ok', { headers: cors });
    }

    const chat = msg.chat.id;
    const command = msg.text.trim().split(/\s+/)[0].toLowerCase();

    const db = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const send = async (text: string) => {
      const response = await fetch(
        `https://api.telegram.org/bot${token}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chat,
            text,
            parse_mode: 'HTML',
          }),
        }
      );

      if (!response.ok) {
        throw new Error('Telegram message sending failed');
      }
    };

    if (['/start', '/help'].includes(command)) {
      await send(
        '❄️ <b>NEWUU WINTER GALA BOT</b>\n\n' +
        '/today — Bugungi ovozlar\n' +
        '/top — Juftliklar reytingi\n' +
        '/total — Jami ovozlar\n' +
        '/voters — Ovoz berganlar ro‘yxati'
      );
    } else if (
      ['/today', '/top', '/total', '/voters'].includes(command)
    ) {
      const { data: couples, error: coupleError } = await db
        .from('admin_vote_summary')
        .select('*')
        .order('vote_count', { ascending: false });

      if (coupleError) throw coupleError;

      const { data: votes, error: voteError } = await db
        .from('votes')
        .select(`
          created_at,
          profiles(full_name),
          couples(name)
        `)
        .order('created_at', { ascending: false });

      if (voteError) throw voteError;

      const allCouples = couples || [];
      const allVotes = votes || [];
      const total = allVotes.length;

      if (command === '/total') {
        await send(`🗳 <b>JAMI OVOZLAR: ${total}</b>`);
      }

      if (command === '/top') {
        const lines = allCouples.map(
          (c: any, i: number) =>
            `${i + 1}. <b>${esc(c.name)}</b> — ${c.vote_count} ta`
        );

        await send(
          `🏆 <b>WINTER GALA LEADERBOARD</b>\n\n${lines.join('\n') || 'Hali ovoz yo‘q.'}`
        );
      }

      if (command === '/today') {
        const now = new Date();

        const tashkentDate = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Tashkent',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(now);

        const start = new Date(`${tashkentDate}T00:00:00+05:00`);

        const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);

        const todayVotes = allVotes.filter((v: any) => {
          const voteDate = new Date(v.created_at);
          return voteDate >= start && voteDate < end;
        });

        const counts: Record<string, number> = {};

        allCouples.forEach((c: any) => {
          counts[c.name] = 0;
        });

        todayVotes.forEach((v: any) => {
          const coupleName = v.couples?.name;
          if (coupleName) {
            counts[coupleName] = (counts[coupleName] || 0) + 1;
          }
        });

        const lines = Object.entries(counts)
          .sort((a, b) => b[1] - a[1])
          .map(
            ([name, count], i) =>
              `${i + 1}. <b>${esc(name)}</b> — ${count} ta ovoz`
          );

        await send(
          `📅 <b>BUGUNGI NATIJA</b>\n\n` +
          `🗳 Bugungi ovozlar: <b>${todayVotes.length}</b>\n\n` +
          `🏆 <b>JUFTLIKLAR NATIJASI:</b>\n` +
          `${lines.join('\n') || 'Hali ovoz yo‘q.'}`
        );
      }

      if (command === '/voters') {
        const lines = allVotes.map(
          (v: any, i: number) =>
            `${i + 1}. ${esc(v.profiles?.full_name || 'Participant')} — ${esc(v.couples?.name || 'Couple')}`
        );

        await send(
          `<b>VOTERS LIST</b>\n\n${lines.join('\n') || 'Hali ovoz yo‘q.'}`
        );
      }
    } else {
      await send('Noma’lum buyruq. /help ni yuboring.');
    }

    return new Response('ok', { headers: cors });

  } catch (error) {
    console.error(error);
    return new Response('Internal server error', {
      status: 500,
      headers: cors,
    });
  }
});

function esc(value: string) {
  return String(value).replace(/[&<>]/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
  }[c]!));
}
