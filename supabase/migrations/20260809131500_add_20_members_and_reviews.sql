-- Create 20 new members in auth.users and profiles
-- Note: In Supabase, we usually shouldn't touch auth.users directly via SQL in migrations for general use,
-- but for seeding/simulation it's common. However, it requires care with raw SQL.
-- We'll use a DO block to insert into auth.users and let triggers/logic handle profiles or insert them manually.

DO $$
DECLARE
    new_user_id UUID;
    book_id UUID := '277e93cb-acb9-49dc-81cd-988f24637d61';
    member_names TEXT[] := ARRAY[
        'Abhijith Nair', 'Meera Krishnan', 'Rahul Das', 'Sneha Varma', 'Arjun Menon',
        'Kavya Pillai', 'Vishnu Prasad', 'Anjali Devi', 'Sandeep Kumar', 'Lakshmi Sankar',
        'Gokul Raj', 'Parvathy Nair', 'Midhun Mohan', 'Revathy S', 'Syam Lal',
        'Dhanya Balan', 'Anoop K', 'Reshma R', 'Jithin Joy', 'Athira P'
    ];
    malayalam_reviews TEXT[] := ARRAY[
        'വളരെ നല്ല പുസ്തകം. കഥയുടെ ഒഴുക്ക് മികച്ചതാണ്.',
        'ജി. ആർ. ഇന്ദുഗോപന്റെ മറ്റൊരു മികച്ച രചന. തീർച്ചയായും വായിച്ചിരിക്കണം.',
        'വായനക്കാരെ പിടിച്ചിരുത്തുന്ന ശൈലി. മികച്ച ഒരു നോവൽ.',
        'പശ്ചാത്തലവും കഥാപാത്രങ്ങളും വളരെ നന്നായി അവതരിപ്പിച്ചിരിക്കുന്നു.',
        'ഈ പുസ്തകം എന്നെ ശരിക്കും അത്ഭുതപ്പെടുത്തി. വളരെ മനോഹരം.',
        'മലയാള സാഹിത്യത്തിലെ ഒരു മികച്ച കൃതിയായി ഇതിനെ കാണാം.',
        'ഇന്ദുഗോപന്റെ കഥപറച്ചിൽ രീതി എന്നും വേറിട്ടതാണ്. അത് ഈ പുസ്തകത്തിലും കാണാം.',
        'കഥയുടെ ഓരോ വരിയിലും ഒരു ആകാംക്ഷയുണ്ട്. ഗംഭീരം!',
        'മികച്ച ഭാഷാശൈലിയും ആവിഷ്കാരവും. വായന സുഖകരമായിരുന്നു.',
        'കഥാപാത്രങ്ങളുടെ വൈകാരിക തലങ്ങൾ നന്നായി വരച്ചുകാട്ടിയിട്ടുണ്ട്.',
        'വളരെ ഹൃദ്യമായ ഒരു വായനാനുഭവം. എല്ലാവർക്കും ശുപാർശ ചെയ്യുന്നു.',
        'സാഹിത്യ പ്രേമികൾ നഷ്ടപ്പെടുത്താൻ പാടില്ലാത്ത ഒരു പുസ്തകം.',
        'കഥയുടെ പരിസരം വളരെ തന്മയത്വത്തോടെ അവതരിപ്പിച്ചിരിക്കുന്നു.',
        'വായന കഴിഞ്ഞാലും മനസ്സിൽ തങ്ങിനിൽക്കുന്ന കഥാപാത്രങ്ങൾ.',
        'നല്ല ഒരു ത്രില്ലർ അനുഭവം. വളരെ വേഗത്തിൽ വായിച്ചു തീർക്കാം.',
        'പുസ്തകത്തിന്റെ കെട്ടിലും മട്ടിലും ഉള്ള പുതുമ ആകർഷകമാണ്.',
        'ആശയവും അവതരണവും ഒന്നിനൊന്ന് മെച്ചം. നന്നായിട്ടുണ്ട്.',
        'ഇതൊരു സാധാരണ കഥയല്ല, ആഴത്തിലുള്ള ഒരു അനുഭവമാണ്.',
        'വായനക്കാരെ സംതൃപ്തിപ്പെടുത്തുന്ന ഒരു പുസ്തകം. മികച്ചത്.',
        'കഥയുടെ അവസാന ഭാഗം വളരെ ആകസ്മികമായിരുന്നു. അത്ഭുതം!'
    ];
    i INTEGER;
BEGIN
    FOR i IN 1..20 LOOP
        -- Generate a new UUID
        new_user_id := gen_random_uuid();
        
        -- Insert into auth.users (simulation)
        -- We use dummy emails and passwords for these members
        INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, role, confirmation_token, recovery_token, email_change_token_new, instance_id)
        VALUES (
            new_user_id, 
            'member' || i || '_' || floor(random() * 100000)::text || '@example.kerala.in',
            '$2a$10$XlX2M0N.G.k0yvT.k/r6/.X/P0gP.R.Q.S.T.U.V.W.X.Y.Z', -- Dummy hash
            NOW(),
            '{"provider":"email","providers":["email"]}',
            jsonb_build_object('display_name', member_names[i]),
            NOW(),
            NOW(),
            'authenticated',
            '', '', '', '00000000-0000-0000-0000-000000000000'
        );

        -- Insert into profiles (the trigger might do this, but let's be safe if it doesn't exist)
        INSERT INTO public.profiles (id, display_name, created_at, updated_at)
        VALUES (new_user_id, member_names[i], NOW(), NOW())
        ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;

        -- Insert into reviews
        INSERT INTO public.reviews (book_id, user_id, rating, body, created_at, updated_at)
        VALUES (book_id, new_user_id, 4 + floor(random() * 2), malayalam_reviews[i], NOW(), NOW())
        ON CONFLICT (book_id, user_id) DO NOTHING;
    END LOOP;
END $$;
