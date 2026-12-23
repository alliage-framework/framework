mkdir -p src/generated/schemas
curl https://spec.openapis.org/oas/3.1/schema/2025-02-13 > src/generated/schemas/v3.1.original.json

# Converts original schema to a Zod schema and its type
npx quicktype -s schema src/generated/schemas/v3.1.original.json --lang typescript-zod -o src/generated/schemas/v3.1.ts -t OpenAPIV31

# Keeps the keys the schema does not list (specification extensions such as "x-..."),
# which z.object() would strip
sed -i.bak 's/z\.object(/z.looseObject(/g' src/generated/schemas/v3.1.ts

# Removes original schema and sed backup
rm src/generated/schemas/v3.1.original.json src/generated/schemas/v3.1.ts.bak
