export type RoadmapItem = {
    id: string;
    title: string;
    desc: string;
    q: number;
    year: number;
    why: string;
    status: 'planned' | 'in-progress' | 'shipped';
    link: string | null;
};
