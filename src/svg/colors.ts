
const raw = "4e79a7f28e2ce1575976b7b259a14fedc949af7aa1ff9da79c755fbab0ab"
export const colors: string[] = [];
for (let i = 0; i < raw.length; i += 6) {
    colors.push(raw.slice(i, i + 6));
}
