-- Strompulse v7: swap the 6 sample Stromreels for clips that have real sound.
-- The old Pexels clips had no sound track at all (Pexels removes audio from its videos).
-- New clips: real Nigerian videos from Wikimedia Commons, re-encoded to 720x1280 MP4 (H.264 + AAC)
-- and stored in our own 'reels' bucket. Licences: CC0 or CC BY-SA 4.0; credits are in the captions.
do $$
declare b text := 'https://evfstgmzwdhtwqogaknp.supabase.co/storage/v1/object/public/reels/';
begin
  update public.strom_reels set video_url = b || 'gbagi-dance.mp4', thumb_url = b || 'gbagi-dance.jpg', place = 'Abuja', topic = 'Music',
    caption = 'The boys are dancing to Gbagi music this evening 🥁🔥 Turn your sound up! (video: Akum20, Wikimedia Commons, CC0)'
   where id = '5a0e0001-0000-4000-8000-000000000001';
  update public.strom_reels set video_url = b || 'garri-market.mp4', thumb_url = b || 'garri-market.jpg', place = null, topic = 'Market',
    caption = 'Garri sellers at the market today 🛍️ How much is a paint of garri in your area? (video: Ei''eke, Wikimedia Commons, CC BY-SA 4.0)'
   where id = '5a0e0001-0000-4000-8000-000000000002';
  update public.strom_reels set video_url = b || 'abuja-rain.mp4', thumb_url = b || 'abuja-rain.jpg', place = 'Abuja', topic = 'Weather',
    caption = 'Rain is falling well here in Abuja 🌧️ Hear the sound! Stay indoors and unplug your appliances if the light starts blinking. (video: Akum20, Wikimedia Commons, CC BY-SA 4.0)'
   where id = '5a0e0001-0000-4000-8000-000000000003';
  update public.strom_reels set video_url = b || 'yoruba-dancers.mp4', thumb_url = b || 'yoruba-dancers.jpg', place = null, topic = 'Music',
    caption = 'Beautiful Yoruba dancers at the celebration 💃🏾 Culture is everything! (video: Akum20, Wikimedia Commons, CC0)'
   where id = '5a0e0001-0000-4000-8000-000000000004';
  update public.strom_reels set video_url = b || 'puff-puff.mp4', thumb_url = b || 'puff-puff.jpg', place = null, topic = 'Food',
    caption = 'Hot puff-puff straight from the pot 🤤 No light, no problem: firewood still works. (video: Akum20, Wikimedia Commons, CC0)'
   where id = '5a0e0001-0000-4000-8000-000000000005';
  update public.strom_reels set video_url = b || 'igbo-cultural-dance.mp4', thumb_url = b || 'igbo-cultural-dance.jpg', place = 'Imo', topic = 'Music',
    caption = 'Cultural day dance 🎉 Igbo culture on full display! (video: Arch-Angel Raphael the Artist, Wikimedia Commons, CC BY-SA 4.0)'
   where id = '5a0e0001-0000-4000-8000-000000000006';
end $$;
select id, author_name, left(caption, 40) as caption, video_url from public.strom_reels where is_sample order by id;
