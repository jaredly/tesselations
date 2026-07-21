
const raw = "4e79a7f28e2ce1575976b7b259a14fedc949af7aa1ff9da79c755fbab0ab"
// const raw = 'e8a186851631820f59d49518204e3aee6756391343010001b4223fcca6a6';
export const colors: string[] = [];
for (let i = 0; i < raw.length; i += 6) {
    colors.push(raw.slice(i, i + 6));
}

// https://coolors.co/palette/471510-eaa085-851631-f1ddd7-820f59-b77799-8b3b7d-010001-391343-bfb0c3
// https://coolors.co/palette/353535-d49518-e8b442-f68f13-bc6600-f1a14f-98330c-010001-cd541d-ee7e3d
// https://coolors.co/palette/4d7071-2b5656-162c26-204e3a-5a6d5a-cca6a6-98425d-010001-6f2b3f-5e1a25
