import { PrismaClient, ContentStatus, AnnouncementType } from '@prisma/client';
import { randomBytes } from 'crypto';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

const PERMISSIONS = [
  // company & settings
  'company:read', 'company:update',
  'settings:read', 'settings:update',
  // services & categories
  'services:read', 'services:create', 'services:update', 'services:delete', 'services:publish',
  'categories:read', 'categories:create', 'categories:update', 'categories:delete',
  // projects & technologies
  'projects:read', 'projects:create', 'projects:update', 'projects:delete', 'projects:publish',
  'technologies:read', 'technologies:create', 'technologies:update', 'technologies:delete',
  // team
  'team:read', 'team:create', 'team:update', 'team:delete', 'team:publish',
  // testimonials
  'testimonials:read', 'testimonials:create', 'testimonials:update', 'testimonials:delete',
  // blog
  'blog:read', 'blog:create', 'blog:update', 'blog:delete', 'blog:publish',
  // inquiries & quotations
  'inquiries:read', 'inquiries:update', 'inquiries:delete',
  'quotations:read', 'quotations:create', 'quotations:update', 'quotations:delete',
  // announcements
  'announcements:read', 'announcements:create', 'announcements:update', 'announcements:delete',
  // media
  'media:read', 'media:upload', 'media:delete',
  // users & roles
  'users:read', 'users:create', 'users:update', 'users:delete',
  'roles:read', 'roles:create', 'roles:update', 'roles:delete',
  // analytics & audit
  'analytics:read',
  'audit-logs:read',
];

const ALL = PERMISSIONS;
const CONTENT = ALL.filter((p) =>
  /^(services|categories|projects|technologies|team|testimonials|blog|announcements):/.test(p),
);
const READ_ONLY = ALL.filter((p) => p.endsWith(':read'));

// Single-company platform roles (see docs/architecture/security.md):
// OWNER   — complete access
// ADMIN   — operational content + permitted users (no role/permission management)
// EDITOR  — assigned content only; no roles, permissions, or system settings
const ROLE_PERMISSIONS: Record<string, string[]> = {
  OWNER: ALL,
  ADMIN: ALL.filter(
    (p) => !['roles:create', 'roles:update', 'roles:delete'].includes(p),
  ),
  EDITOR: [
    ...READ_ONLY.filter((p) =>
      /^(services|categories|projects|technologies|team|testimonials|blog|announcements|media|inquiries|quotations|analytics):/.test(p),
    ),
    ...CONTENT.filter((p) => !p.endsWith(':delete')),
    'media:upload',
    'inquiries:update',
    'quotations:update',
  ],
};

async function main() {
  console.log('Seeding COBEL TECH SOLUTIONS database...');

  // ── Permissions ──
  for (const name of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { name },
      update: {},
      create: { name, description: name },
    });
  }

  // ── Roles ──
  const roles: Record<string, string> = {};
  for (const [name, perms] of Object.entries(ROLE_PERMISSIONS)) {
    const role = await prisma.role.upsert({
      where: { name },
      update: { isSystem: true },
      create: { name, isSystem: true, description: `${name} role` },
    });
    roles[name] = role.id;

    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    const permissionRows = await prisma.permission.findMany({
      where: { name: { in: perms } },
    });
    await prisma.rolePermission.createMany({
      data: permissionRows.map((p) => ({ roleId: role.id, permissionId: p.id })),
      skipDuplicates: true,
    });
  }

  // Remove retired roles (e.g. SUPER_ADMIN/VIEWER from earlier seeds)
  await prisma.role.deleteMany({
    where: { name: { notIn: Object.keys(ROLE_PERMISSIONS) }, isSystem: true },
  });

  // ── Owner account (bootstrap) ──
  // Credentials come from env only — never hardcoded. If no password is
  // provided, a random one is generated and printed once to the console.
  const ownerEmail = process.env.SEED_OWNER_EMAIL ?? 'owner@cobel.tech';
  let ownerPassword = process.env.SEED_OWNER_PASSWORD;
  if (!ownerPassword) {
    ownerPassword = randomBytes(18).toString('base64url');
    console.log(`Generated OWNER password for ${ownerEmail}: ${ownerPassword}`);
    console.log('Store it securely — it will not be shown again.');
  }
  const passwordHash = await argon2.hash(ownerPassword);

  const owner = await prisma.user.upsert({
    where: { email: ownerEmail },
    update: {},
    create: {
      email: ownerEmail,
      name: 'COBEL Owner',
      passwordHash,
      status: 'ACTIVE',
    },
  });

  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: owner.id, roleId: roles.OWNER } },
    update: {},
    create: { userId: owner.id, roleId: roles.OWNER },
  });
  console.log(`Owner user: ${ownerEmail}`);

  // ── Company profile (singleton) ──
  await prisma.companyProfile.upsert({
    where: { isSingleton: true },
    update: {},
    create: {
      isSingleton: true,
      name: 'COBEL TECH SOLUTIONS',
      tagline: 'Engineering the future, one solution at a time',
      about:
        'COBEL TECH SOLUTIONS is a technology company delivering software engineering, cloud, and digital transformation services.',
      email: 'hello@cobel.tech',
      phone: '+000 000 0000',
      city: 'Capital City',
      country: 'Country',
      logoUrl: '/logos/cobel-logo.jpg',
      socials: {},
    },
  });

  // ── Service categories ──
  const categories = ['Web Development', 'Mobile & Cloud', 'Consulting'];
  const categoryIds: Record<string, string> = {};
  for (const [i, name] of categories.entries()) {
    const cat = await prisma.serviceCategory.upsert({
      where: { slug: name.toLowerCase().replace(/\s+/g, '-') },
      update: {},
      create: {
        name,
        slug: name.toLowerCase().replace(/\s+/g, '-'),
        order: i,
      },
    });
    categoryIds[name] = cat.id;
  }

  // ── Services ──
  const services = [
    { title: 'Custom Web Applications', slug: 'custom-web-applications', category: 'Web Development', summary: 'Bespoke web platforms built with modern stacks.', features: ['React/Next.js', 'NestJS APIs', 'PostgreSQL'], order: 1 },
    { title: 'E-Commerce Solutions', slug: 'e-commerce-solutions', category: 'Web Development', summary: 'Scalable storefronts and payment integrations.', features: ['Headless commerce', 'Payment gateways', 'Inventory sync'], order: 2 },
    { title: 'Cloud & DevOps', slug: 'cloud-devops', category: 'Mobile & Cloud', summary: 'Infrastructure as code and CI/CD pipelines.', features: ['Docker', 'Kubernetes', 'AWS/GCP/Azure'], order: 3 },
    { title: 'Mobile Applications', slug: 'mobile-applications', category: 'Mobile & Cloud', summary: 'Cross-platform iOS and Android apps.', features: ['React Native', 'Flutter', 'Push notifications'], order: 4 },
    { title: 'IT Consulting', slug: 'it-consulting', category: 'Consulting', summary: 'Technology strategy and digital transformation.', features: ['Architecture reviews', 'Roadmapping', 'Team enablement'], order: 5 },
  ];
  for (const s of services) {
    await prisma.service.upsert({
      where: { slug: s.slug },
      update: {},
      create: {
        title: s.title,
        slug: s.slug,
        summary: s.summary,
        description: `${s.summary} Delivered by the COBEL engineering team.`,
        features: s.features,
        order: s.order,
        status: ContentStatus.PUBLISHED,
        categoryId: categoryIds[s.category],
        isFeatured: true,
      },
    });
  }

  // ── Technologies ──
  const techs = [
    ['TypeScript', 'Frontend'], ['React', 'Frontend'], ['Next.js', 'Frontend'],
    ['React Native', 'Mobile'], ['Flutter', 'Mobile'],
    ['Node.js', 'Backend'], ['NestJS', 'Backend'], ['PostgreSQL', 'Database'],
    ['Docker', 'DevOps'], ['AWS', 'Cloud'], ['GraphQL', 'Backend'],
  ] as const;
  const techIds: Record<string, string> = {};
  for (const [i, [name, category]] of techs.entries()) {
    const t = await prisma.technology.upsert({
      where: { slug: name.toLowerCase().replace(/\./g, '-') },
      update: {},
      create: {
        name,
        slug: name.toLowerCase().replace(/\./g, '-'),
        category,
        order: i,
      },
    });
    techIds[name] = t.id;
  }

  // ── Projects ──
  const projects = [
    { title: 'NovaBank Platform', slug: 'novabank-platform', client: 'NovaBank', summary: 'Core banking web platform migration.', techs: ['TypeScript', 'Next.js', 'PostgreSQL', 'Docker'], featured: true },
    { title: 'ShopSphere', slug: 'shopsphere', client: 'RetailCo', summary: 'Headless e-commerce rebuild.', techs: ['React', 'Node.js', 'AWS'], featured: true },
    { title: 'HealthTrack Mobile', slug: 'healthtrack-mobile', client: 'MediCore', summary: 'Telehealth companion app.', techs: ['React Native', 'GraphQL', 'AWS'] },
  ];
  for (const [i, p] of projects.entries()) {
    const project = await prisma.project.upsert({
      where: { slug: p.slug },
      update: {},
      create: {
        title: p.title,
        slug: p.slug,
        client: p.client,
        summary: p.summary,
        description: `${p.summary} — full case study available on request.`,
        status: ContentStatus.PUBLISHED,
        featured: p.featured,
        order: i,
      },
    });
    for (const t of p.techs) {
      await prisma.projectTechnology.upsert({
        where: { projectId_technologyId: { projectId: project.id, technologyId: techIds[t] } },
        update: {},
        create: { projectId: project.id, technologyId: techIds[t] },
      });
    }
  }

  // ── Team ──
  const team = [
    { name: 'Alex Morgan', role: 'CEO & Founder', bio: '20+ years in enterprise software.' },
    { name: 'Priya Sharma', role: 'CTO', bio: 'Cloud architecture and platform engineering.' },
    { name: 'Daniel Okafor', role: 'Lead Engineer', bio: 'Full-stack systems and performance.' },
  ];
  for (const [i, m] of team.entries()) {
    const exists = await prisma.teamMember.findFirst({ where: { name: m.name } });
    if (!exists) {
      await prisma.teamMember.create({
        data: { name: m.name, role: m.role, bio: m.bio, order: i, status: ContentStatus.PUBLISHED },
      });
    }
  }

  // ── Testimonials ──
  const testimonials = [
    { clientName: 'Jane Smith', clientCompany: 'NovaBank', quote: 'COBEL delivered ahead of schedule with exceptional quality.', rating: 5 },
    { clientName: 'Mark Lee', clientCompany: 'RetailCo', quote: 'The team understood our business, not just the ticket.', rating: 5 },
  ];
  for (const [i, t] of testimonials.entries()) {
    const exists = await prisma.testimonial.findFirst({ where: { clientName: t.clientName } });
    if (!exists) {
      await prisma.testimonial.create({
        data: { ...t, order: i, status: ContentStatus.PUBLISHED },
      });
    }
  }

  // ── Blog categories ──
  const blogCategories = ['News', 'Tutorials', 'Case Studies', 'Engineering', 'Company'];
  const blogCategoryIds: Record<string, string> = {};
  for (const [i, name] of blogCategories.entries()) {
    const cat = await prisma.blogCategory.upsert({
      where: { slug: name.toLowerCase().replace(/\s+/g, '-') },
      update: {},
      create: {
        name,
        slug: name.toLowerCase().replace(/\s+/g, '-'),
        order: i,
      },
    });
    blogCategoryIds[name] = cat.id;
  }

  // ── Blog ──
  const posts = [
    {
      title: 'Welcome to COBEL Tech Solutions',
      slug: 'welcome-to-cobel',
      excerpt: 'Who we are, how we partner with engineering leaders, and what we build.',
      coverUrl: '/logos/cobel-logo.jpg',
      body: '<p>Welcome to the COBEL TECH SOLUTIONS blog. Here we share architecture notes, delivery practices, and lessons learned shipping production software.</p><h2>What to expect</h2><p>Our engineers write about TypeScript, NestJS, Next.js, PostgreSQL performance, and pragmatic cloud operations.</p>',
      category: 'Company',
      tags: ['announcement', 'engineering'],
      readMinutes: 3,
      daysAgo: 14,
    },
    {
      title: 'Zero-Downtime PostgreSQL Migrations in Production',
      slug: 'zero-downtime-postgres-migrations',
      excerpt: 'A practical expand-and-contract checklist for evolving schemas without locking live traffic.',
      body: '<p>Schema changes are one of the highest-risk moments in continuous delivery. Using an expand-and-contract workflow keeps old and new application code compatible during rollouts.</p><h2>Key steps</h2><ul><li>Add nullable columns or new tables first without blocking writes.</li><li>Backfill data in small batches to avoid vacuum and replication lag.</li><li>Switch reads and drop deprecated columns in a follow-up release.</li></ul>',
      category: 'Engineering',
      tags: ['postgresql', 'devops', 'reliability'],
      readMinutes: 5,
      daysAgo: 7,
    },
    {
      title: 'Designing Clean API Boundaries Between Next.js and NestJS',
      slug: 'nextjs-nestjs-api-boundaries',
      excerpt: 'How typed contracts, server-side caching, and clear DTO validation prevent drift across teams.',
      body: '<p>Keeping frontend and backend aligned gets harder as products grow. Explicit DTOs on the API paired with thin server fetchers in Next.js keep pages fast and type-safe.</p><h2>Core principles</h2><ul><li>Validate every request payload at the controller boundary.</li><li>Keep internal Docker service URLs separate from browser-facing API URLs.</li><li>Return consistent error envelopes so UI forms handle failures gracefully.</li></ul>',
      category: 'Tutorials',
      tags: ['nextjs', 'nestjs', 'typescript'],
      readMinutes: 6,
      daysAgo: 2,
    },
  ];
  for (const b of posts) {
    await prisma.blogPost.upsert({
      where: { slug: b.slug },
      update: {},
      create: {
        title: b.title,
        slug: b.slug,
        excerpt: b.excerpt,
        coverUrl: 'coverUrl' in b ? b.coverUrl : undefined,
        body: b.body,
        categoryId: blogCategoryIds[b.category],
        tags: b.tags,
        readMinutes: b.readMinutes,
        authorId: owner.id,
        status: ContentStatus.PUBLISHED,
        publishedAt: new Date(Date.now() - b.daysAgo * 86_400_000),
      },
    });
  }

  // ── Announcement ──
  await prisma.announcement.upsert({
    where: { id: '00000000-0000-0000-0000-0000000000a1' },
    update: {},
    create: {
      id: '00000000-0000-0000-0000-0000000000a1',
      title: 'Welcome to COBEL TECH SOLUTIONS',
      body: 'Our new website is live.',
      type: AnnouncementType.INFO,
      isActive: true,
    },
  });

  // ── Site settings ──
  const settings: [string, unknown, string][] = [
    ['site.tagline', 'Engineering the future, one solution at a time', 'general'],
    ['seo.defaultTitle', 'COBEL TECH SOLUTIONS', 'seo'],
    ['seo.defaultDescription', 'Technology solutions for ambitious companies.', 'seo'],
    ['contact.email', 'hello@cobel.tech', 'contact'],
  ];
  for (const [key, value, group] of settings) {
    await prisma.siteSettings.upsert({
      where: { key },
      update: {},
      create: { key, value: value as object, group },
    });
  }

  console.log('Seed complete.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
