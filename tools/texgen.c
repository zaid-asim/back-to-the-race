/*
 * texgen.c — Standalone Zero-Dependency C99 Procedural PBR Texture Synthesis Engine
 *
 * Pure mathematical shading & physically grounded colors ONLY.
 * All textures (except circular brake rotor & radial smoke sprite) are strictly
 * seamlessly tileable via integer-periodic coordinates.
 *
 * Build:
 *   gcc -O3 -lm -o tools/texgen tools/texgen.c
 *   (Also clean under: gcc -std=c99 -O3 -Wall -Wextra -Wpedantic tools/texgen.c -lm -o tools/texgen)
 *
 * Features:
 *   - Built-in minimal PNG encoder (uncompressed DEFLATE stored blocks,
 *     zlib wrapper, Adler32, IEEE CRC32). Supports Grayscale (0), RGB (2), RGBA (6).
 *   - Periodic 2D gradient Perlin noise (C2 quintic fade)
 *   - Periodic multi-octave fBM, domain-warped fBM, ridged multifractal noise
 *   - Periodic Worley cellular distance (F1, F2, cell hash) for rock/ashlar cleavage
 *   - Analytical central-difference Sobel tangent-space normal map generator (OpenGL +Y up)
 *   - Multi-scale periodic cavity ambient occlusion estimator
 */

#ifndef _POSIX_C_SOURCE
#define _POSIX_C_SOURCE 199309L
#endif

#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#ifndef M_PI
#define M_PI 3.14159265358979323846
#endif

#define TWO_PI (6.28318530717958647692f)

/* ============================================================================
 * 1. MATH & PERIODIC HASH UTILITIES
 * ============================================================================ */

static inline float clampf(float x, float lo, float hi) {
    return x < lo ? lo : (x > hi ? hi : x);
}

static inline float clamp01(float x) {
    return x < 0.0f ? 0.0f : (x > 1.0f ? 1.0f : x);
}

static inline float lerpf(float a, float b, float t) {
    return a + (b - a) * t;
}

static inline float smoothstepf(float e0, float e1, float x) {
    float t = clamp01((x - e0) / (e1 - e0));
    return t * t * (3.0f - 2.0f * t);
}

static inline float fractf_pos(float x) {
    float f = x - floorf(x);
    return f < 0.0f ? f + 1.0f : f;
}

static inline int wrap_i(int v, int p) {
    int m = v % p;
    return m < 0 ? m + p : m;
}

static inline uint8_t to_u8(float v) {
    float c = clamp01(v) * 255.0f + 0.5f;
    if (c < 0.0f) return 0u;
    if (c > 255.0f) return 255u;
    return (uint8_t)c;
}

/* SplitMix-style deterministic 32-bit mixer */
static inline uint32_t hash3(int x, int y, uint32_t seed) {
    uint32_t h = (uint32_t)x * 374761393u
               + (uint32_t)y * 668265263u
               + seed * 2147483647u;
    h = (h ^ (h >> 13)) * 1274126177u;
    h ^= (h >> 16);
    return h;
}

static inline float hash01(int x, int y, uint32_t seed) {
    return (float)(hash3(x, y, seed) & 0x00FFFFFFu) * (1.0f / 16777216.0f);
}

static inline float periodic_hash01(int x, int y, int px, int py, uint32_t seed) {
    return hash01(wrap_i(x, px), wrap_i(y, py), seed);
}

/* ============================================================================
 * 2. MINIMAL ZERO-DEPENDENCY PNG ENCODER (GRAY / RGB / RGBA)
 *    RFC 1951 Stored DEFLATE + RFC 1950 zlib + Adler32 + IEEE CRC32
 * ============================================================================ */

static uint32_t g_crc_table[256];
static int g_crc_ready = 0;

static void crc32_init(void) {
    if (g_crc_ready) return;
    for (uint32_t i = 0; i < 256u; i++) {
        uint32_t c = i;
        for (int k = 0; k < 8; k++) {
            c = (c & 1u) ? (0xEDB88320u ^ (c >> 1)) : (c >> 1);
        }
        g_crc_table[i] = c;
    }
    g_crc_ready = 1;
}

static uint32_t crc32_update(uint32_t crc, const uint8_t *data, size_t len) {
    for (size_t i = 0; i < len; i++) {
        crc = g_crc_table[(crc ^ data[i]) & 0xFFu] ^ (crc >> 8);
    }
    return crc;
}

static uint32_t adler32_calc(const uint8_t *data, size_t len) {
    uint32_t a = 1u, b = 0u;
    size_t i = 0;
    while (i < len) {
        size_t chunk = len - i;
        if (chunk > 5552u) chunk = 5552u;
        for (size_t j = 0; j < chunk; j++) {
            a += data[i + j];
            b += a;
        }
        a %= 65521u;
        b %= 65521u;
        i += chunk;
    }
    return (b << 16) | a;
}

static inline void put_be32(uint8_t *out, uint32_t v) {
    out[0] = (uint8_t)((v >> 24) & 0xFFu);
    out[1] = (uint8_t)((v >> 16) & 0xFFu);
    out[2] = (uint8_t)((v >>  8) & 0xFFu);
    out[3] = (uint8_t)(v & 0xFFu);
}

static inline void put_le16(uint8_t *out, uint16_t v) {
    out[0] = (uint8_t)(v & 0xFFu);
    out[1] = (uint8_t)((v >> 8) & 0xFFu);
}

static int png_write_chunk(FILE *fp, const char type[4], const uint8_t *data, size_t len) {
    uint8_t header[8];
    put_be32(header, (uint32_t)len);
    memcpy(header + 4, type, 4);
    if (fwrite(header, 1, 8, fp) != 8) return -1;
    if (len > 0 && fwrite(data, 1, len, fp) != len) return -1;
    uint32_t crc = 0xFFFFFFFFu;
    crc = crc32_update(crc, (const uint8_t *)type, 4);
    if (len > 0) crc = crc32_update(crc, data, len);
    crc ^= 0xFFFFFFFFu;
    uint8_t crc_bytes[4];
    put_be32(crc_bytes, crc);
    if (fwrite(crc_bytes, 1, 4, fp) != 4) return -1;
    return 0;
}

/* color_type: 0 = Grayscale (1ch), 2 = RGB (3ch), 6 = RGBA (4ch) */
static int write_png(const char *path, int w, int h, int color_type, const uint8_t *pixels) {
    crc32_init();
    int channels = (color_type == 0) ? 1 : (color_type == 2 ? 3 : (color_type == 6 ? 4 : 0));
    if (channels == 0 || w <= 0 || h <= 0) return -1;

    size_t row_bytes = (size_t)w * (size_t)channels;
    size_t raw_size = (size_t)h * (row_bytes + 1u);
    uint8_t *raw = (uint8_t *)malloc(raw_size);
    if (!raw) return -1;

    for (int y = 0; y < h; y++) {
        uint8_t *dst = raw + (size_t)y * (row_bytes + 1u);
        dst[0] = 0u; /* PNG filter type 0: None */
        memcpy(dst + 1, pixels + (size_t)y * row_bytes, row_bytes);
    }

    uint32_t adler = adler32_calc(raw, raw_size);
    const size_t max_blk = 65535u;
    size_t num_blocks = (raw_size == 0) ? 1u : ((raw_size + max_blk - 1u) / max_blk);
    size_t zlib_size = 2u + num_blocks * 5u + raw_size + 4u;

    uint8_t *zlib_buf = (uint8_t *)malloc(zlib_size);
    if (!zlib_buf) {
        free(raw);
        return -1;
    }

    size_t pos = 0;
    zlib_buf[pos++] = 0x78u; /* CM=8 (DEFLATE), CINFO=7 (32K window) */
    zlib_buf[pos++] = 0x01u; /* FLEVEL=0, FDICT=0, FCHECK=1 (0x7801 % 31 == 0) */

    size_t src_off = 0;
    for (size_t b = 0; b < num_blocks; b++) {
        size_t rem = raw_size - src_off;
        uint16_t blen = (uint16_t)(rem > max_blk ? max_blk : rem);
        uint16_t nlen = (uint16_t)(~blen & 0xFFFFu);
        uint8_t is_final = (b + 1u == num_blocks) ? 1u : 0u;
        zlib_buf[pos++] = is_final; /* BFINAL=is_final, BTYPE=00 (uncompressed stored) */
        put_le16(zlib_buf + pos, blen); pos += 2;
        put_le16(zlib_buf + pos, nlen); pos += 2;
        if (blen > 0) {
            memcpy(zlib_buf + pos, raw + src_off, blen);
            pos += blen;
            src_off += blen;
        }
    }
    put_be32(zlib_buf + pos, adler);
    pos += 4;
    free(raw);

    FILE *fp = fopen(path, "wb");
    if (!fp) {
        free(zlib_buf);
        return -1;
    }

    static const uint8_t sig[8] = { 137u, 80u, 78u, 71u, 13u, 10u, 26u, 10u };
    int err = 0;
    if (fwrite(sig, 1, 8, fp) != 8) err = -1;

    uint8_t ihdr[13];
    put_be32(ihdr + 0, (uint32_t)w);
    put_be32(ihdr + 4, (uint32_t)h);
    ihdr[8] = 8u;                 /* bit depth */
    ihdr[9] = (uint8_t)color_type;
    ihdr[10] = 0u;                /* compression method */
    ihdr[11] = 0u;                /* filter method */
    ihdr[12] = 0u;                /* interlace method */

    if (!err && png_write_chunk(fp, "IHDR", ihdr, 13) != 0) err = -1;
    if (!err && png_write_chunk(fp, "IDAT", zlib_buf, pos) != 0) err = -1;
    if (!err && png_write_chunk(fp, "IEND", NULL, 0) != 0) err = -1;

    fclose(fp);
    free(zlib_buf);
    return err;
}

static uint64_t g_total_bytes = 0;
static int g_total_files = 0;
static const char *g_out_dir = "public/textures";

static void save_png_report(const char *filename, int w, int h, int color_type, const uint8_t *pixels) {
    char path[1024];
    int n = snprintf(path, sizeof(path), "%s/%s", g_out_dir, filename);
    if (n <= 0 || (size_t)n >= sizeof(path)) {
        fprintf(stderr, "Path overflow for %s\n", filename);
        exit(1);
    }
    if (write_png(path, w, h, color_type, pixels) != 0) {
        fprintf(stderr, "ERROR: failed to write %s\n", path);
        exit(1);
    }
    FILE *fp = fopen(path, "rb");
    long sz = 0;
    if (fp) {
        fseek(fp, 0, SEEK_END);
        sz = ftell(fp);
        fclose(fp);
    }
    g_total_bytes += (uint64_t)(sz > 0 ? sz : 0);
    g_total_files++;
    const char *fmt = (color_type == 0) ? "GRAY" : (color_type == 2 ? "RGB " : "RGBA");
    printf("  [OK] %-32s %4dx%-4d %s  %9ld bytes\n", filename, w, h, fmt, sz);
}

/* ============================================================================
 * 3. PERIODIC 2D NOISE PRIMITIVES
 * ============================================================================ */

/* 16 evenly spaced unit gradient vectors for isotropic Perlin noise */
static const float g_grad_x[16] = {
     1.000000f,  0.923880f,  0.707107f,  0.382683f,
     0.000000f, -0.382683f, -0.707107f, -0.923880f,
    -1.000000f, -0.923880f, -0.707107f, -0.382683f,
     0.000000f,  0.382683f,  0.707107f,  0.923880f
};
static const float g_grad_y[16] = {
     0.000000f,  0.382683f,  0.707107f,  0.923880f,
     1.000000f,  0.923880f,  0.707107f,  0.382683f,
     0.000000f, -0.382683f, -0.707107f, -0.923880f,
    -1.000000f, -0.923880f, -0.707107f, -0.382683f
};

static inline float fade_c2(float t) {
    return t * t * t * (t * (t * 6.0f - 15.0f) + 10.0f);
}

static inline float grad_dot(int ix, int iy, int px, int py, float dx, float dy, uint32_t seed) {
    uint32_t h = hash3(wrap_i(ix, px), wrap_i(iy, py), seed) & 15u;
    return g_grad_x[h] * dx + g_grad_y[h] * dy;
}

/* Periodic 2D gradient Perlin noise: u,v in [0,1) wrap cleanly every px,py lattice cells.
 * Returns approx [-1, 1] scaled for full dynamic range. */
static float perlin2d_p(float u, float v, int px, int py, uint32_t seed) {
    float x = u * (float)px;
    float y = v * (float)py;
    int x0 = (int)floorf(x);
    int y0 = (int)floorf(y);
    float fx = x - (float)x0;
    float fy = y - (float)y0;
    float sx = fade_c2(fx);
    float sy = fade_c2(fy);

    float n00 = grad_dot(x0,     y0,     px, py, fx,        fy,        seed);
    float n10 = grad_dot(x0 + 1, y0,     px, py, fx - 1.0f, fy,        seed);
    float n01 = grad_dot(x0,     y0 + 1, px, py, fx,        fy - 1.0f, seed);
    float n11 = grad_dot(x0 + 1, y0 + 1, px, py, fx - 1.0f, fy - 1.0f, seed);

    float nx0 = lerpf(n00, n10, sx);
    float nx1 = lerpf(n01, n11, sx);
    return clampf(lerpf(nx0, nx1, sy) * 1.41421356f, -1.0f, 1.0f);
}

/* Multi-octave periodic fBM returning [0, 1] */
static float fbm2d_p(float u, float v, int base_px, int base_py, int octaves, float gain, uint32_t seed) {
    float sum = 0.0f;
    float amp = 1.0f;
    float norm = 0.0f;
    int px = base_px;
    int py = base_py;
    for (int i = 0; i < octaves; i++) {
        sum += amp * (perlin2d_p(u, v, px, py, seed + (uint32_t)i * 1013u) * 0.5f + 0.5f);
        norm += amp;
        amp *= gain;
        px *= 2;
        py *= 2;
    }
    return norm > 0.0f ? clamp01(sum / norm) : 0.5f;
}

/* Domain-warped periodic fBM returning [0, 1] */
static float warped_fbm2d_p(float u, float v, int base_px, int base_py, int octaves,
                            float gain, float warp_strength, int warp_px, int warp_py,
                            uint32_t seed) {
    float qx = fbm2d_p(u, v, warp_px, warp_py, 3, 0.52f, seed + 4099u) - 0.5f;
    float qy = fbm2d_p(u, v, warp_px, warp_py, 3, 0.52f, seed + 8191u) - 0.5f;
    return fbm2d_p(u + qx * warp_strength, v + qy * warp_strength,
                   base_px, base_py, octaves, gain, seed);
}

/* Ridged multifractal periodic noise returning [0, 1] (Musgrave style) */
static float ridged2d_p(float u, float v, int base_px, int base_py, int octaves,
                        float gain, float ridge_offset, uint32_t seed) {
    float sum = 0.0f;
    float amp = 0.55f;
    float norm = 0.0f;
    float weight = 1.0f;
    int px = base_px;
    int py = base_py;
    for (int i = 0; i < octaves; i++) {
        float n = perlin2d_p(u, v, px, py, seed + (uint32_t)i * 2111u);
        float sig = ridge_offset - fabsf(n);
        if (sig < 0.0f) sig = 0.0f;
        sig *= sig;
        sig *= weight;
        weight = clamp01(sig * 2.0f);
        sum += sig * amp;
        norm += amp;
        amp *= gain;
        px *= 2;
        py *= 2;
    }
    return norm > 0.0f ? clamp01(sum / norm) : 0.0f;
}

typedef struct {
    float f1;
    float f2;
    float edge;     /* f2 - f1 */
    float cell_id;  /* [0, 1) deterministic hash for winning cell */
} WorleyRes;

/* Periodic 2D Worley cellular distance (ONLY for rock strata cleavage / ashlar masonry, NOT asphalt!) */
static WorleyRes worley2d_p(float u, float v, int cx, int cy, float jitter, uint32_t seed) {
    float x = u * (float)cx;
    float y = v * (float)cy;
    int ix = (int)floorf(x);
    int iy = (int)floorf(y);

    float f1 = 1e9f;
    float f2 = 1e9f;
    float win_id = 0.0f;

    for (int dy = -1; dy <= 1; dy++) {
        for (int dx = -1; dx <= 1; dx++) {
            int nx = ix + dx;
            int ny = iy + dy;
            int wx = wrap_i(nx, cx);
            int wy = wrap_i(ny, cy);
            float ox = 0.5f + (hash01(wx, wy, seed) - 0.5f) * jitter;
            float oy = 0.5f + (hash01(wx, wy, seed + 577u) - 0.5f) * jitter;
            float px = (float)nx + ox;
            float py = (float)ny + oy;
            float ddx = px - x;
            float ddy = py - y;
            float d = sqrtf(ddx * ddx + ddy * ddy);
            if (d < f1) {
                f2 = f1;
                f1 = d;
                win_id = hash01(wx, wy, seed + 9973u);
            } else if (d < f2) {
                f2 = d;
            }
        }
    }
    WorleyRes r;
    r.f1 = f1;
    r.f2 = f2;
    r.edge = f2 - f1;
    r.cell_id = win_id;
    return r;
}

typedef struct {
    float f1;
    float f2;
    float edge;
    float cell_id;
    float dx;       /* vector from winning cell center to query point (in cell units) */
    float dy;
} WorleyFacetRes;

/* Periodic 2D Worley helper returning local vector to cell seed for flat tilted crystal facets */
static WorleyFacetRes worley_facet2d_p(float u, float v, int cx, int cy, float jitter, uint32_t seed) {
    float x = u * (float)cx;
    float y = v * (float)cy;
    int ix = (int)floorf(x);
    int iy = (int)floorf(y);

    float f1 = 1e9f;
    float f2 = 1e9f;
    float win_id = 0.0f;
    float win_dx = 0.0f;
    float win_dy = 0.0f;

    for (int dy = -1; dy <= 1; dy++) {
        for (int dx = -1; dx <= 1; dx++) {
            int nx = ix + dx;
            int ny = iy + dy;
            int wx = wrap_i(nx, cx);
            int wy = wrap_i(ny, cy);
            float ox = 0.5f + (hash01(wx, wy, seed) - 0.5f) * jitter;
            float oy = 0.5f + (hash01(wx, wy, seed + 577u) - 0.5f) * jitter;
            float px = (float)nx + ox;
            float py = (float)ny + oy;
            float ddx = x - px;
            float ddy = y - py;
            float d = sqrtf(ddx * ddx + ddy * ddy);
            if (d < f1) {
                f2 = f1;
                f1 = d;
                win_id = hash01(wx, wy, seed + 9973u);
                win_dx = ddx;
                win_dy = ddy;
            } else if (d < f2) {
                f2 = d;
            }
        }
    }
    WorleyFacetRes r;
    r.f1 = f1;
    r.f2 = f2;
    r.edge = f2 - f1;
    r.cell_id = win_id;
    r.dx = win_dx;
    r.dy = win_dy;
    return r;
}

/* ============================================================================
 * 4. ANALYTICAL SOBEL NORMAL MAP & CAVITY AO GENERATORS
 * ============================================================================ */

static inline float sample_h_wrap(const float *h, int w, int ht, int x, int y) {
    int wx = wrap_i(x, w);
    int wy = wrap_i(y, ht);
    return h[(size_t)wy * (size_t)w + (size_t)wx];
}

/* Central-difference 3x3 Sobel normal map (OpenGL tangent space: +X right, +Y up, +Z out).
 * With PNG row 0 at v=1 (Three.js default flipY=true), dh/dv = -(h(y+1)-h(y-1)),
 * so (-dh/du, -dh/dv, 1) = (-dx, +dy, 1). */
static void height_to_normal_sobel(const float *h, int w, int ht, float strength, uint8_t *out_rgb) {
    for (int y = 0; y < ht; y++) {
        for (int x = 0; x < w; x++) {
            float tl = sample_h_wrap(h, w, ht, x - 1, y - 1);
            float t  = sample_h_wrap(h, w, ht, x,     y - 1);
            float tr = sample_h_wrap(h, w, ht, x + 1, y - 1);
            float l  = sample_h_wrap(h, w, ht, x - 1, y);
            float r  = sample_h_wrap(h, w, ht, x + 1, y);
            float bl = sample_h_wrap(h, w, ht, x - 1, y + 1);
            float b  = sample_h_wrap(h, w, ht, x,     y + 1);
            float br = sample_h_wrap(h, w, ht, x + 1, y + 1);

            float dx = ((tr + 2.0f * r + br) - (tl + 2.0f * l + bl)) * (strength * 0.125f);
            float dy = ((bl + 2.0f * b + br) - (tl + 2.0f * t + tr)) * (strength * 0.125f);

            float nx = -dx;
            float ny =  dy;
            float nz = 1.0f;
            float inv = 1.0f / sqrtf(nx * nx + ny * ny + nz * nz);
            size_t idx = ((size_t)y * (size_t)w + (size_t)x) * 3u;
            out_rgb[idx + 0] = to_u8(nx * inv * 0.5f + 0.5f);
            out_rgb[idx + 1] = to_u8(ny * inv * 0.5f + 0.5f);
            out_rgb[idx + 2] = to_u8(nz * inv * 0.5f + 0.5f);
        }
    }
}

/* Multi-radius periodic cavity ambient occlusion approximation in [0.15, 1.0] */
static void compute_cavity_ao(const float *h, int w, int ht, int rad1, int rad2, float strength, float *out_ao) {
    static const int ox[8] = { -1, 0, 1, -1, 1, -1, 0, 1 };
    static const int oy[8] = { -1, -1, -1, 0, 0, 1, 1, 1 };
    for (int y = 0; y < ht; y++) {
        for (int x = 0; x < w; x++) {
            float hc = h[(size_t)y * (size_t)w + (size_t)x];
            float sum1 = 0.0f;
            float sum2 = 0.0f;
            for (int k = 0; k < 8; k++) {
                sum1 += sample_h_wrap(h, w, ht, x + ox[k] * rad1, y + oy[k] * rad1);
                sum2 += sample_h_wrap(h, w, ht, x + ox[k] * rad2, y + oy[k] * rad2);
            }
            float avg = (sum1 * 0.55f + sum2 * 0.45f) * 0.125f;
            float occ = (avg - hc) * strength;
            if (occ < 0.0f) occ = 0.0f;
            out_ao[(size_t)y * (size_t)w + (size_t)x] = clampf(1.0f - occ, 0.22f, 1.0f);
        }
    }
}

/* Helper buffer bundle for PBR texture synthesis */
typedef struct {
    int w;
    int h;
    float *height;
    float *ao;
    uint8_t *albedo;
    uint8_t *normal;
    uint8_t *rough;
} TexBuf;

static TexBuf alloc_tex(int w, int h, int need_rough) {
    TexBuf b;
    b.w = w;
    b.h = h;
    size_t n = (size_t)w * (size_t)h;
    b.height = (float *)malloc(n * sizeof(float));
    b.ao     = (float *)malloc(n * sizeof(float));
    b.albedo = (uint8_t *)malloc(n * 3u);
    b.normal = (uint8_t *)malloc(n * 3u);
    b.rough  = need_rough ? (uint8_t *)malloc(n) : NULL;
    if (!b.height || !b.ao || !b.albedo || !b.normal || (need_rough && !b.rough)) {
        fprintf(stderr, "ERROR: out of memory allocating %dx%d texture buffers\n", w, h);
        exit(1);
    }
    return b;
}

static void free_tex(TexBuf *b) {
    free(b->height);
    free(b->ao);
    free(b->albedo);
    free(b->normal);
    free(b->rough);
    memset(b, 0, sizeof(*b));
}

/* ============================================================================
 * 5. PBR TEXTURE GENERATORS
 * ============================================================================ */

/* 1 & 2. ASPHALT (dry coastal charcoal + alpine weathered slate)
 * ZERO painted lines, ZERO Voronoi cobblestone grids, ZERO cartoon stripes! */
static void gen_asphalt(int alpine) {
    const int S = 1024;
    TexBuf t = alloc_tex(S, S, 1);
    uint32_t seed = alpine ? 2029u : 1013u;

    /* Pass 1: mineral aggregate micro-grain + macro tarmac wear + rare hairline tar seam */
    float *track_buf = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    float *seam_buf  = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    float *macro_buf = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    float *frost_buf = alpine ? (float *)malloc((size_t)S * (size_t)S * sizeof(float)) : NULL;
    if (!track_buf || !seam_buf || !macro_buf || (alpine && !frost_buf)) {
        fprintf(stderr, "OOM in gen_asphalt\n");
        exit(1);
    }

    for (int y = 0; y < S; y++) {
        float v = (float)y / (float)S;
        for (int x = 0; x < S; x++) {
            float u = (float)x / (float)S;
            size_t i = (size_t)y * (size_t)S + (size_t)x;

            float macro = warped_fbm2d_p(u, v, 4, 4, 4, 0.50f, 0.08f, 4, 4, seed);
            float mid   = fbm2d_p(u, v, 16, 16, 4, 0.52f, seed + 173u);
            float fine  = fbm2d_p(u, v, 64, 64, 3, 0.55f, seed + 547u);

            /* Pure periodic mineral aggregate speckle (crushed basalt / granite grit) */
            float grit1 = periodic_hash01(x, y, S, S, seed + 991u);
            float grit2 = periodic_hash01(x >> 1, y >> 1, S >> 1, S >> 1, seed + 1307u);
            float chip  = (grit1 * 0.58f + grit2 * 0.42f);

            /* Subtle dual worn rubberized tire tracks (symmetric along road width u) */
            float wobble = (fbm2d_p(u, v, 2, 4, 2, 0.5f, seed + 2203u) - 0.5f) * 0.014f;
            float uw = u + wobble;
            float t1 = expf(-powf((uw - 0.23f) / 0.062f, 2.0f));
            float t2 = expf(-powf((uw - 0.36f) / 0.062f, 2.0f));
            float t3 = expf(-powf((uw - 0.64f) / 0.062f, 2.0f));
            float t4 = expf(-powf((uw - 0.77f) / 0.062f, 2.0f));
            float wear_mod = 0.72f + 0.28f * fbm2d_p(u, v, 2, 4, 3, 0.5f, seed + 2711u);
            float tire = clamp01((t1 + t2 + t3 + t4) * wear_mod);

            /* Rare, subtle hairline longitudinal tar-sealed paving seam (NO loops or Voronoi webs!) */
            float seam_wobble = (fbm2d_p(u, v, 2, 4, 3, 0.50f, seed + 3313u) - 0.5f) * 0.018f;
            float seam_dist   = fabsf(fractf_pos(u + seam_wobble) - 0.50f);
            float seam_line   = expf(-powf(seam_dist / 0.0022f, 2.0f));
            float seam_mask   = smoothstepf(0.46f, 0.72f, fbm2d_p(u, v, 2, 4, 3, 0.52f, seed + 3571u));
            float seam        = seam_line * seam_mask * 0.72f;

            float h = macro * 0.18f + mid * 0.22f + fine * 0.24f + chip * 0.36f;
            /* Rubber wear slightly smooths exposed aggregate tops */
            h = lerpf(h, macro * 0.18f + mid * 0.16f + fine * 0.18f + chip * 0.26f + 0.11f, tire * 0.45f);
            /* Hairline tar seal slightly recessed with soft lip */
            h -= seam * 0.18f;

            t.height[i] = clamp01(h);
            track_buf[i] = tire;
            seam_buf[i]  = seam;
            macro_buf[i] = macro;

            if (alpine) {
                /* Subtle salt haze + damp black-frost patches along edges and hollows */
                float frost_noise = warped_fbm2d_p(u, v, 4, 4, 4, 0.54f, 0.10f, 4, 4, seed + 4409u);
                float edge_bias = smoothstepf(0.28f, 0.50f, fabsf(u - 0.5f));
                float hollow = smoothstepf(0.56f, 0.34f, macro);
                frost_buf[i] = clamp01(frost_noise * (0.42f + 0.58f * edge_bias) * (0.55f + 0.45f * hollow));
            }
        }
    }

    compute_cavity_ao(t.height, S, S, 1, 3, 2.2f, t.ao);
    height_to_normal_sobel(t.height, S, S, alpine ? 9.5f : 10.5f, t.normal);

    /* Pass 2: physically grounded albedo & roughness */
    for (int y = 0; y < S; y++) {
        for (int x = 0; x < S; x++) {
            size_t i = (size_t)y * (size_t)S + (size_t)x;
            float u = (float)x / (float)S;
            float v = (float)y / (float)S;
            float macro = macro_buf[i];
            float tire  = track_buf[i];
            float seam  = seam_buf[i];
            float ao    = t.ao[i];

            float grit1 = periodic_hash01(x, y, S, S, seed + 991u);
            float quartz = (grit1 > 0.945f) ? ((grit1 - 0.945f) * 18.0f) : 0.0f; /* subtle bright mineral flecks */
            float aggregate = t.height[i] - 0.5f;
            float dust_edge = smoothstepf(0.39f, 0.50f, fabsf(u - 0.5f)) * (0.35f + 0.65f * macro);

            float r, g, b, rough;
            if (!alpine) {
                /* Deep charcoal mineral aggregate (sunlit neutral-cool basalt) */
                r = 0.145f + macro * 0.055f + aggregate * 0.125f + quartz * 0.085f;
                g = 0.147f + macro * 0.054f + aggregate * 0.122f + quartz * 0.083f;
                b = 0.155f + macro * 0.052f + aggregate * 0.118f + quartz * 0.080f;

                /* Very subtle warm dry mineral tone on far outer margin */
                r = lerpf(r, 0.28f, dust_edge * 0.18f);
                g = lerpf(g, 0.26f, dust_edge * 0.18f);
                b = lerpf(b, 0.22f, dust_edge * 0.18f);

                rough = 0.80f + (0.5f - macro) * 0.12f + (0.5f - grit1) * 0.14f - quartz * 0.10f;

                /* Dual worn rubberized tire tracks: darker bitumen + lower roughness */
                float dark = 1.0f - tire * 0.26f;
                r *= dark; g *= dark; b *= dark;
                rough -= tire * 0.22f;
            } else {
                /* Weathered cool grey slate tarmac + subtle frost/salt variation */
                float frost = frost_buf[i];
                float salt_band = smoothstepf(0.55f, 0.82f, fbm2d_p(u, v, 8, 4, 3, 0.55f, seed + 5501u));
                float damp_spot = smoothstepf(0.62f, 0.84f, fbm2d_p(u, v, 4, 4, 3, 0.50f, seed + 6101u));

                r = 0.245f + macro * 0.075f + aggregate * 0.140f + quartz * 0.095f;
                g = 0.262f + macro * 0.078f + aggregate * 0.140f + quartz * 0.095f;
                b = 0.295f + macro * 0.082f + aggregate * 0.142f + quartz * 0.100f;

                /* Subtle pale winter road-salt film */
                float salt = frost * salt_band * 0.48f;
                r = lerpf(r, 0.54f, salt);
                g = lerpf(g, 0.56f, salt);
                b = lerpf(b, 0.60f, salt);

                /* Subtle frost/damp slate darkening */
                float dark = 1.0f - tire * 0.24f - damp_spot * 0.14f;
                r *= dark; g *= dark; b *= dark;

                rough = 0.72f + (0.5f - macro) * 0.18f + (0.5f - grit1) * 0.15f;
                rough -= tire * 0.20f;
                rough -= damp_spot * 0.28f;
                rough = lerpf(rough, 0.90f, salt * 0.65f);
                rough = lerpf(rough, 0.34f, smoothstepf(0.45f, 0.82f, frost) * (1.0f - salt_band) * 0.55f);
            }

            /* Hairline rare tar seam (glossy pitch-black bitumen) */
            float tar_mix = clamp01(seam * 0.88f);
            r = lerpf(r, 0.055f, tar_mix);
            g = lerpf(g, 0.057f, tar_mix);
            b = lerpf(b, 0.062f, tar_mix);
            rough = lerpf(rough, 0.26f, smoothstepf(0.15f, 0.65f, seam));

            /* Subtle cavity AO darkening between aggregate chips */
            float ao_mul = lerpf(1.0f, ao, 0.55f);
            t.albedo[i * 3u + 0] = to_u8(r * ao_mul);
            t.albedo[i * 3u + 1] = to_u8(g * ao_mul);
            t.albedo[i * 3u + 2] = to_u8(b * ao_mul);
            t.rough[i] = to_u8(clampf(rough, 0.20f, 0.96f));
        }
    }

    if (!alpine) {
        save_png_report("asphalt_dry_albedo.png", S, S, 2, t.albedo);
        save_png_report("asphalt_dry_normal.png", S, S, 2, t.normal);
        save_png_report("asphalt_dry_rough.png",  S, S, 0, t.rough);
    } else {
        save_png_report("asphalt_alpine_albedo.png", S, S, 2, t.albedo);
        save_png_report("asphalt_alpine_normal.png", S, S, 2, t.normal);
        save_png_report("asphalt_alpine_rough.png",  S, S, 0, t.rough);
    }

    free(track_buf);
    free(seam_buf);
    free(macro_buf);
    free(frost_buf);
    free_tex(&t);
}

/* 3. CLIFF ROCK (stratified granite/limestone ridged multifractal + Worley cleavage) */
static void gen_cliff_rock(void) {
    const int S = 512;
    TexBuf t = alloc_tex(S, S, 1);
    float *strata_buf = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    float *crack_buf  = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    float *band_buf   = (float *)malloc((size_t)S * (size_t)S * sizeof(float));

    for (int y = 0; y < S; y++) {
        float v = (float)y / (float)S;
        for (int x = 0; x < S; x++) {
            float u = (float)x / (float)S;
            size_t i = (size_t)y * (size_t)S + (size_t)x;

            /* Anisotropic warped sedimentary/granite bedding strata */
            float warp_y = (warped_fbm2d_p(u, v, 3, 3, 4, 0.50f, 0.12f, 3, 3, 3001u) - 0.5f) * 0.22f;
            float warp_x = (fbm2d_p(u, v, 4, 4, 3, 0.50f, 3187u) - 0.5f) * 0.08f;
            float vu = v + warp_y;
            float uu = u + warp_x;

            float ridged = ridged2d_p(uu, vu, 4, 10, 5, 0.54f, 1.0f, 3329u);
            float strata1 = sinf(vu * TWO_PI * 7.0f + ridged * 1.9f) * 0.5f + 0.5f;
            float strata2 = sinf(vu * TWO_PI * 15.0f - ridged * 1.1f) * 0.5f + 0.5f;
            float strata = strata1 * 0.52f + strata2 * 0.22f + 0.26f * fbm2d_p(uu, vu, 2, 16, 3, 0.50f, 3499u);

            /* Subtle broken granite cleavage planes modulated by ridged bands (NO spiderweb!) */
            WorleyRes w1 = worley2d_p(uu, vu, 4, 6, 0.85f, 3671u);
            float crack_mask = smoothstepf(0.45f, 0.85f, fbm2d_p(u, v, 4, 4, 3, 0.50f, 3889u));
            float fissure = (1.0f - smoothstepf(0.008f, 0.055f, w1.edge)) * crack_mask * 0.42f;

            float micro = fbm2d_p(u, v, 32, 32, 3, 0.55f, 4057u);
            float grit  = periodic_hash01(x, y, S, S, 4211u);

            float h = ridged * 0.54f + strata * 0.26f + micro * 0.18f - fissure * 0.22f + (grit - 0.5f) * 0.045f;

            t.height[i]   = clamp01(h);
            strata_buf[i] = ridged;
            crack_buf[i]  = fissure;
            band_buf[i]   = strata;
        }
    }

    compute_cavity_ao(t.height, S, S, 2, 6, 3.2f, t.ao);
    height_to_normal_sobel(t.height, S, S, 18.0f, t.normal);

    for (int y = 0; y < S; y++) {
        for (int x = 0; x < S; x++) {
            size_t i = (size_t)y * (size_t)S + (size_t)x;
            float u = (float)x / (float)S;
            float v = (float)y / (float)S;
            float rg = strata_buf[i];
            float cr = crack_buf[i];
            float bd = band_buf[i];
            float ao = t.ao[i];
            float mineral = fbm2d_p(u, v, 6, 12, 3, 0.52f, 4391u);
            float grit = periodic_hash01(x, y, S, S, 4517u);

            /* Cool alpine granite base blended with warm weathered limestone bands */
            float r = lerpf(0.24f, 0.52f, bd) + (rg - 0.5f) * 0.16f;
            float g = lerpf(0.24f, 0.49f, bd) + (rg - 0.5f) * 0.14f;
            float b = lerpf(0.24f, 0.44f, bd) + (rg - 0.5f) * 0.12f;

            /* Subtle warm ochre / iron-oxide strata bands */
            float iron = smoothstepf(0.54f, 0.84f, mineral) * bd * 0.34f;
            r = lerpf(r, 0.54f, iron);
            g = lerpf(g, 0.42f, iron);
            b = lerpf(b, 0.31f, iron);

            /* Natural ridge-valley cavity AO darkening */
            float shade = lerpf(0.46f, 1.0f, ao) * (1.0f - cr * 0.45f);
            r = (r + (grit - 0.5f) * 0.045f) * shade;
            g = (g + (grit - 0.5f) * 0.045f) * shade;
            b = (b + (grit - 0.5f) * 0.040f) * shade;

            float rough = 0.76f + cr * 0.16f + (1.0f - rg) * 0.12f + (grit - 0.5f) * 0.08f;

            t.albedo[i * 3u + 0] = to_u8(r);
            t.albedo[i * 3u + 1] = to_u8(g);
            t.albedo[i * 3u + 2] = to_u8(b);
            t.rough[i] = to_u8(clampf(rough, 0.62f, 0.97f));
        }
    }

    save_png_report("cliff_rock_albedo.png", S, S, 2, t.albedo);
    save_png_report("cliff_rock_normal.png", S, S, 2, t.normal);
    save_png_report("cliff_rock_rough.png",  S, S, 0, t.rough);
    free(strata_buf); free(crack_buf); free(band_buf);
    free_tex(&t);
}

/* 4. STONE MASONRY (clean staggered ashlar retaining wall relief + Worley cleavage facets) */
static void gen_stone_masonry(void) {
    const int S = 512;
    TexBuf t = alloc_tex(S, S, 1);
    float *mortar_buf = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    float *id_buf     = (float *)malloc((size_t)S * (size_t)S * sizeof(float));

    const int ROWS = 8;
    const int COLS = 4;

    for (int y = 0; y < S; y++) {
        float v = (float)y / (float)S;
        for (int x = 0; x < S; x++) {
            float u = (float)x / (float)S;
            size_t i = (size_t)y * (size_t)S + (size_t)x;

            /* Subtle organic stone edge wobble */
            float wu = u + (fbm2d_p(u, v, 8, 8, 3, 0.50f, 5101u) - 0.5f) * 0.0085f;
            float wv = v + (fbm2d_p(u, v, 8, 8, 3, 0.50f, 5233u) - 0.5f) * 0.0065f;

            float ry = fractf_pos(wv) * (float)ROWS;
            int row = wrap_i((int)floorf(ry), ROWS);
            float fy = ry - floorf(ry);

            /* Running-bond stagger (half-block + subtle deterministic row shift) */
            float row_shift = ((row & 1) ? 0.5f : 0.0f) + (hash01(row, 17, 5407u) - 0.5f) * 0.14f;
            float rx = fractf_pos(wu + row_shift / (float)COLS) * (float)COLS;
            int col = wrap_i((int)floorf(rx), COLS);
            float fx = rx - floorf(rx);

            float bid = hash01(col, row, 5591u);

            /* Aspect-corrected distance to block edge (mortar joint + beveled arris) */
            float edge_x = fminf(fx, 1.0f - fx) * 2.0f;       /* [0, 1] scaled for width */
            float edge_y = fminf(fy, 1.0f - fy);              /* [0, 0.5] */
            float min_edge = fminf(edge_x * 0.5f, edge_y);    /* isotropic approx since COLS*2 == ROWS */

            float joint_w = 0.036f;
            float bevel_w = 0.105f;
            float mortar = 1.0f - smoothstepf(joint_w, joint_w + 0.018f, min_edge);
            float bevel  = smoothstepf(joint_w, bevel_w, min_edge);

            /* Hand-dressed stone relief: subtle Worley facet + fBM rock grain */
            WorleyRes wc = worley2d_p(u, v, 16, 16, 0.85f, 5779u);
            float stone_tex = fbm2d_p(u, v, 16, 16, 4, 0.52f, 5981u);
            float chip      = periodic_hash01(x, y, S, S, 6133u);

            float block_base = 0.52f + (bid - 0.5f) * 0.16f;
            float block_h = block_base + (stone_tex - 0.5f) * 0.18f + (wc.edge * 0.08f) + (chip - 0.5f) * 0.035f;
            float mortar_h = 0.12f + (stone_tex - 0.5f) * 0.06f + (chip - 0.5f) * 0.04f;

            float h = lerpf(mortar_h, block_h, bevel * (1.0f - mortar * 0.85f));
            t.height[i]   = clamp01(h);
            mortar_buf[i] = mortar;
            id_buf[i]     = bid;
        }
    }

    compute_cavity_ao(t.height, S, S, 2, 5, 3.4f, t.ao);
    height_to_normal_sobel(t.height, S, S, 16.0f, t.normal);

    for (int y = 0; y < S; y++) {
        float v = (float)y / (float)S;
        for (int x = 0; x < S; x++) {
            float u = (float)x / (float)S;
            size_t i = (size_t)y * (size_t)S + (size_t)x;
            float m  = mortar_buf[i];
            float id = id_buf[i];
            float ao = t.ao[i];

            float stone_var = fbm2d_p(u, v, 12, 12, 3, 0.52f, 6311u);
            float grime = smoothstepf(0.45f, 0.88f, fbm2d_p(u, v, 4, 8, 3, 0.55f, 6481u));

            /* Cohesive dressed limestone / pale alpine ashlar palette */
            float warm = (id - 0.5f) * 0.16f;
            float val  = 0.44f + (id - 0.5f) * 0.12f + (stone_var - 0.5f) * 0.10f;
            float sr = val + 0.035f + warm * 0.45f;
            float sg = val + 0.020f + warm * 0.25f;
            float sb = val - 0.008f - warm * 0.18f;

            /* Subtle top-down moss/rain patina */
            sr = lerpf(sr, 0.30f, grime * 0.20f);
            sg = lerpf(sg, 0.31f, grime * 0.18f);
            sb = lerpf(sb, 0.28f, grime * 0.20f);

            /* Recessed sandy lime mortar */
            float mr = 0.27f + (stone_var - 0.5f) * 0.05f;
            float mg = 0.26f + (stone_var - 0.5f) * 0.05f;
            float mb = 0.235f + (stone_var - 0.5f) * 0.04f;

            float r = lerpf(sr, mr, m) * lerpf(1.0f, ao, 0.72f);
            float g = lerpf(sg, mg, m) * lerpf(1.0f, ao, 0.72f);
            float b = lerpf(sb, mb, m) * lerpf(1.0f, ao, 0.72f);
            float rough = lerpf(0.76f + (0.5f - stone_var) * 0.14f, 0.94f, m);

            t.albedo[i * 3u + 0] = to_u8(r);
            t.albedo[i * 3u + 1] = to_u8(g);
            t.albedo[i * 3u + 2] = to_u8(b);
            t.rough[i] = to_u8(clampf(rough, 0.62f, 0.98f));
        }
    }

    save_png_report("stone_masonry_albedo.png", S, S, 2, t.albedo);
    save_png_report("stone_masonry_normal.png", S, S, 2, t.normal);
    save_png_report("stone_masonry_rough.png",  S, S, 0, t.rough);
    free(mortar_buf); free(id_buf);
    free_tex(&t);
}

/* 5. GRASS SCRUB (subtle sunlit olive-earth micro-grain shading, NO drawn blades!) */
static void gen_grass_scrub(void) {
    const int S = 512;
    TexBuf t = alloc_tex(S, S, 1);
    float *patch_buf = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    float *soil_buf  = (float *)malloc((size_t)S * (size_t)S * sizeof(float));

    for (int y = 0; y < S; y++) {
        float v = (float)y / (float)S;
        for (int x = 0; x < S; x++) {
            float u = (float)x / (float)S;
            size_t i = (size_t)y * (size_t)S + (size_t)x;

            float macro = warped_fbm2d_p(u, v, 4, 4, 4, 0.52f, 0.10f, 4, 4, 7001u);
            float clump = fbm2d_p(u, v, 16, 16, 4, 0.54f, 7177u);
            float micro = fbm2d_p(u, v, 64, 64, 2, 0.55f, 7351u);
            float grit  = periodic_hash01(x, y, S, S, 7517u);

            float soil = smoothstepf(0.42f, 0.22f, macro * 0.72f + clump * 0.28f);
            float h = macro * 0.24f + clump * 0.32f + micro * 0.28f + grit * 0.16f - soil * 0.14f;

            t.height[i]  = clamp01(h);
            patch_buf[i] = macro * 0.55f + clump * 0.45f;
            soil_buf[i]  = soil;
        }
    }

    compute_cavity_ao(t.height, S, S, 1, 3, 2.5f, t.ao);
    height_to_normal_sobel(t.height, S, S, 11.0f, t.normal);

    for (int y = 0; y < S; y++) {
        for (int x = 0; x < S; x++) {
            size_t i = (size_t)y * (size_t)S + (size_t)x;
            float p  = patch_buf[i];
            float sl = soil_buf[i];
            float ao = t.ao[i];
            float grit = periodic_hash01(x, y, S, S, 7691u);

            /* Sunlit Mediterranean olive-green / warm sage turf */
            float gr = lerpf(0.22f, 0.36f, p) + (grit - 0.5f) * 0.045f;
            float gg = lerpf(0.27f, 0.39f, p) + (grit - 0.5f) * 0.050f;
            float gb = lerpf(0.13f, 0.19f, p) + (grit - 0.5f) * 0.030f;

            /* Warm dry earth pockets */
            float er = 0.34f + (grit - 0.5f) * 0.05f;
            float eg = 0.28f + (grit - 0.5f) * 0.04f;
            float eb = 0.19f + (grit - 0.5f) * 0.03f;

            float r = lerpf(gr, er, sl) * lerpf(1.0f, ao, 0.58f);
            float g = lerpf(gg, eg, sl) * lerpf(1.0f, ao, 0.58f);
            float b = lerpf(gb, eb, sl) * lerpf(1.0f, ao, 0.58f);
            float rough = 0.84f + sl * 0.10f + (0.5f - p) * 0.08f + (grit - 0.5f) * 0.06f;

            t.albedo[i * 3u + 0] = to_u8(r);
            t.albedo[i * 3u + 1] = to_u8(g);
            t.albedo[i * 3u + 2] = to_u8(b);
            t.rough[i] = to_u8(clampf(rough, 0.74f, 0.98f));
        }
    }

    save_png_report("grass_scrub_albedo.png", S, S, 2, t.albedo);
    save_png_report("grass_scrub_normal.png", S, S, 2, t.normal);
    save_png_report("grass_scrub_rough.png",  S, S, 0, t.rough);
    free(patch_buf); free(soil_buf);
    free_tex(&t);
}

/* 6. SNOW GROUND (wind-sculpted subtle sastrugi drifts + crystalline micro-sparkles) */
static void gen_snow_ground(void) {
    const int S = 512;
    TexBuf t = alloc_tex(S, S, 1);

    for (int y = 0; y < S; y++) {
        float v = (float)y / (float)S;
        for (int x = 0; x < S; x++) {
            float u = (float)x / (float)S;
            size_t i = (size_t)y * (size_t)S + (size_t)x;

            /* Wind-sculpted soft elongated drifts */
            float drift = warped_fbm2d_p(u, v, 2, 6, 4, 0.48f, 0.09f, 2, 4, 8011u);
            float ripple = sinf((v * 5.0f + drift * 1.4f + u * 1.0f) * TWO_PI) * 0.5f + 0.5f;
            float powder = fbm2d_p(u, v, 32, 32, 3, 0.52f, 8221u);
            float spark_h = periodic_hash01(x, y, S, S, 8443u);
            float spark = (spark_h > 0.992f) ? 1.0f : 0.0f;

            float h = drift * 0.58f + ripple * 0.16f + powder * 0.22f + spark * 0.04f;
            t.height[i] = clamp01(h);
        }
    }

    compute_cavity_ao(t.height, S, S, 2, 6, 1.4f, t.ao);
    height_to_normal_sobel(t.height, S, S, 7.5f, t.normal);

    for (int y = 0; y < S; y++) {
        for (int x = 0; x < S; x++) {
            size_t i = (size_t)y * (size_t)S + (size_t)x;
            float h  = t.height[i];
            float ao = t.ao[i];
            float spark_h = periodic_hash01(x, y, S, S, 8443u);
            float spark = (spark_h > 0.990f) ? smoothstepf(0.990f, 0.999f, spark_h) : 0.0f;

            /* Cool alpine shadow tint in troughs, soft sunlit off-white on crests (never flat clipped white) */
            float r = lerpf(0.76f, 0.92f, h) * lerpf(1.0f, ao, 0.35f) + spark * 0.06f;
            float g = lerpf(0.81f, 0.94f, h) * lerpf(1.0f, ao, 0.28f) + spark * 0.05f;
            float b = lerpf(0.89f, 0.96f, h) * lerpf(1.0f, ao, 0.18f) + spark * 0.04f;

            float rough = lerpf(0.78f, 0.62f, h) - spark * 0.52f;

            t.albedo[i * 3u + 0] = to_u8(r);
            t.albedo[i * 3u + 1] = to_u8(g);
            t.albedo[i * 3u + 2] = to_u8(b);
            t.rough[i] = to_u8(clampf(rough, 0.14f, 0.88f));
        }
    }

    save_png_report("snow_ground_albedo.png", S, S, 2, t.albedo);
    save_png_report("snow_ground_normal.png", S, S, 2, t.normal);
    save_png_report("snow_ground_rough.png",  S, S, 0, t.rough);
    free_tex(&t);
}

/* 7. CARBON WEAVE (exact mathematical 2x2 diagonal twill carbon fiber) */
static void gen_carbon_weave(void) {
    const int S = 512;
    const int TOWS = 16; /* 32 px per tow, divides 512 cleanly */
    TexBuf t = alloc_tex(S, S, 1);
    float *orient_buf = (float *)malloc((size_t)S * (size_t)S * sizeof(float));

    for (int y = 0; y < S; y++) {
        float vf = ((float)y / (float)S) * (float)TOWS;
        int iy = (int)floorf(vf);
        float fy = vf - (float)iy;
        for (int x = 0; x < S; x++) {
            float uf = ((float)x / (float)S) * (float)TOWS;
            int ix = (int)floorf(uf);
            float fx = uf - (float)ix;
            size_t i = (size_t)y * (size_t)S + (size_t)x;

            /* Exact 2x2 diagonal twill: warp (horizontal) vs weft (vertical) */
            int diag = wrap_i(ix + iy, 4);
            int is_warp = (diag < 2);

            float across = is_warp ? fy : fx;   /* [0,1] across tow width */
            float along  = is_warp ? fx : fy;   /* [0,1] along tow travel */

            /* Smooth rounded parabolic tow cross-section */
            float profile_w = sinf(across * (float)M_PI);
            profile_w = powf(clamp01(profile_w), 0.55f);

            /* Gentle undulation over/under adjacent orthogonal tows */
            int phase = is_warp ? diag : wrap_i(diag - 2, 4);
            float arch = sinf(((along + (float)phase) * 0.5f) * (float)M_PI);
            float crown = 0.72f + 0.28f * clamp01(arch);

            /* Fine parallel carbon micro-filament striations along the tow */
            float fil = sinf(across * TWO_PI * 12.0f) * 0.5f + 0.5f;
            float micro = 0.90f + 0.10f * fil;

            float h = profile_w * crown * micro;
            t.height[i]   = clamp01(h);
            orient_buf[i] = is_warp ? 1.0f : 0.0f;
        }
    }

    compute_cavity_ao(t.height, S, S, 1, 2, 2.8f, t.ao);
    height_to_normal_sobel(t.height, S, S, 12.0f, t.normal);

    for (int y = 0; y < S; y++) {
        for (int x = 0; x < S; x++) {
            size_t i = (size_t)y * (size_t)S + (size_t)x;
            float h  = t.height[i];
            float ao = t.ao[i];
            float ori = orient_buf[i];

            /* Orthogonal fiber reflection contrast (satin sheen signature of dry/clearcoated carbon) */
            float base = lerpf(0.055f, 0.155f, h);
            float sheen = lerpf(0.0f, 0.055f, ori) * h;
            float val = (base + sheen) * lerpf(1.0f, ao, 0.65f);

            /* Clear-coat satin carbon roughness: low on fiber crowns, higher inside weave troughs */
            float rough = lerpf(0.46f, 0.21f, h) + lerpf(0.03f, -0.02f, ori);

            t.albedo[i * 3u + 0] = to_u8(val * 0.97f);
            t.albedo[i * 3u + 1] = to_u8(val * 0.99f);
            t.albedo[i * 3u + 2] = to_u8(val * 1.04f);
            t.rough[i] = to_u8(clampf(rough, 0.18f, 0.56f));
        }
    }

    save_png_report("carbon_weave_albedo.png", S, S, 2, t.albedo);
    save_png_report("carbon_weave_normal.png", S, S, 2, t.normal);
    save_png_report("carbon_weave_rough.png",  S, S, 0, t.rough);
    free(orient_buf);
    free_tex(&t);
}

/* 8. BRAKE ROTOR (radial brushed lathe grooves + spiral cross-drilled ventilation holes) */
static void gen_brake_rotor(void) {
    const int S = 512;
    TexBuf t = alloc_tex(S, S, 1);
    float *hole_buf = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    float *hat_buf  = (float *)malloc((size_t)S * (size_t)S * sizeof(float));

    const int SPIRAL_ARMS = 10;
    const int HOLES_PER_ARM = 4;

    for (int y = 0; y < S; y++) {
        float dy = ((float)y + 0.5f) / (float)S - 0.5f;
        for (int x = 0; x < S; x++) {
            float dx = ((float)x + 0.5f) / (float)S - 0.5f;
            size_t i = (size_t)y * (size_t)S + (size_t)x;

            float r = sqrtf(dx * dx + dy * dy);
            float theta = atan2f(dy, dx);

            /* Outer disc vs recessed inner hat geometry */
            float outer_mask = 1.0f - smoothstepf(0.478f, 0.486f, r);
            float hat_mask   = 1.0f - smoothstepf(0.225f, 0.242f, r);
            float disc_ring  = outer_mask * (1.0f - hat_mask);

            /* Fine radial brushed lathe turning grooves on friction ring */
            float g1 = sinf(r * TWO_PI * 115.0f) * 0.5f + 0.5f;
            float g2 = sinf(r * TWO_PI * 240.0f + 1.2f) * 0.5f + 0.5f;
            float g3 = sinf(r * TWO_PI * 52.0f + theta * 2.0f) * 0.5f + 0.5f;
            float lathe = (g1 * 0.48f + g2 * 0.30f + g3 * 0.22f);

            /* Spiral cross-drilled ventilation holes + crisp countersink bevel */
            float hole_depth = 0.0f;
            float chamfer = 0.0f;
            if (disc_ring > 0.01f) {
                for (int arm = 0; arm < SPIRAL_ARMS; arm++) {
                    float base_a = (float)arm * (TWO_PI / (float)SPIRAL_ARMS);
                    for (int k = 0; k < HOLES_PER_ARM; k++) {
                        float kt = (float)k / (float)(HOLES_PER_ARM - 1);
                        float hr = lerpf(0.282f, 0.438f, kt);
                        float ha = base_a + kt * 0.34f;
                        float hx = cosf(ha) * hr;
                        float hy = sinf(ha) * hr;
                        float dist = sqrtf((dx - hx) * (dx - hx) + (dy - hy) * (dy - hy));
                        if (dist < 0.022f) {
                            float hd = 1.0f - smoothstepf(0.0105f, 0.0135f, dist);
                            float ch = (1.0f - smoothstepf(0.012f, 0.021f, dist)) * (1.0f - hd);
                            if (hd > hole_depth) hole_depth = hd;
                            if (ch > chamfer) chamfer = ch;
                        }
                    }
                }
            }

            /* Recessed hat mounting bolts (5 radial bosses) + center bore */
            float hat_detail = 0.0f;
            float center_bore = 1.0f - smoothstepf(0.088f, 0.098f, r);
            if (hat_mask > 0.01f) {
                for (int b = 0; b < 5; b++) {
                    float ba = (float)b * (TWO_PI / 5.0f);
                    float bx = cosf(ba) * 0.160f;
                    float by = sinf(ba) * 0.160f;
                    float bd = sqrtf((dx - bx) * (dx - bx) + (dy - by) * (dy - by));
                    hat_detail += (1.0f - smoothstepf(0.020f, 0.028f, bd)) * 0.35f;
                }
            }

            float h_disc = 0.66f + (lathe - 0.5f) * 0.16f - chamfer * 0.14f - hole_depth * 0.64f;
            float h_hat  = 0.36f + hat_detail - center_bore * 0.34f;
            float h = lerpf(h_disc, h_hat, hat_mask);
            h = lerpf(0.05f, h, outer_mask);

            t.height[i] = clamp01(h);
            hole_buf[i] = clamp01(hole_depth + center_bore);
            hat_buf[i]  = hat_mask;
        }
    }

    compute_cavity_ao(t.height, S, S, 1, 3, 3.0f, t.ao);
    height_to_normal_sobel(t.height, S, S, 14.0f, t.normal);

    for (int y = 0; y < S; y++) {
        float dy = ((float)y + 0.5f) / (float)S - 0.5f;
        for (int x = 0; x < S; x++) {
            float dx = ((float)x + 0.5f) / (float)S - 0.5f;
            size_t i = (size_t)y * (size_t)S + (size_t)x;
            float r_pos = sqrtf(dx * dx + dy * dy);
            float h = t.height[i];
            float ao = t.ao[i];
            float hl = hole_buf[i];
            float ht = hat_buf[i];

            /* Brushed cast-iron/stainless friction disc with subtle heat tint */
            float heat = sinf(r_pos * TWO_PI * 10.0f) * 0.5f + 0.5f;
            float steel = 0.52f + (h - 0.60f) * 0.55f;
            float cr = steel * (1.02f + heat * 0.03f);
            float cg = steel * 1.00f;
            float cb = steel * (0.98f + (1.0f - heat) * 0.04f);

            /* Dark anodized aluminum inner hat */
            float hr = 0.14f + (h - 0.35f) * 0.25f;
            float hg = 0.145f + (h - 0.35f) * 0.25f;
            float hb = 0.16f + (h - 0.35f) * 0.25f;

            float r = lerpf(cr, hr, ht) * lerpf(1.0f, ao, 0.72f);
            float g = lerpf(cg, hg, ht) * lerpf(1.0f, ao, 0.72f);
            float b = lerpf(cb, hb, ht) * lerpf(1.0f, ao, 0.72f);

            /* Pitch-dark drilled ventilation holes & center bore */
            r = lerpf(r, 0.025f, hl);
            g = lerpf(g, 0.026f, hl);
            b = lerpf(b, 0.030f, hl);

            float rough = lerpf(0.24f + (1.0f - h) * 0.22f, 0.48f, ht);
            rough = lerpf(rough, 0.90f, hl);

            t.albedo[i * 3u + 0] = to_u8(r);
            t.albedo[i * 3u + 1] = to_u8(g);
            t.albedo[i * 3u + 2] = to_u8(b);
            t.rough[i] = to_u8(clampf(rough, 0.18f, 0.95f));
        }
    }

    save_png_report("brake_rotor_albedo.png", S, S, 2, t.albedo);
    save_png_report("brake_rotor_normal.png", S, S, 2, t.normal);
    save_png_report("brake_rotor_rough.png",  S, S, 0, t.rough);
    free(hole_buf); free(hat_buf);
    free_tex(&t);
}

/* 9. BARK PINE (vertically fissured domain-warped bark relief) */
static void gen_bark_pine(void) {
    const int S = 512;
    TexBuf t = alloc_tex(S, S, 1);
    float *furrow_buf = (float *)malloc((size_t)S * (size_t)S * sizeof(float));

    for (int y = 0; y < S; y++) {
        float v = (float)y / (float)S;
        for (int x = 0; x < S; x++) {
            float u = (float)x / (float)S;
            size_t i = (size_t)y * (size_t)S + (size_t)x;

            /* Vertically stretched domain-warped ridged multifractal bark plates */
            float wx = (fbm2d_p(u, v, 4, 2, 3, 0.50f, 9001u) - 0.5f) * 0.055f;
            float wy = (fbm2d_p(u, v, 4, 4, 3, 0.50f, 9161u) - 0.5f) * 0.030f;
            float uu = u + wx;
            float vv = v + wy;

            float ridge_main = ridged2d_p(uu, vv, 16, 4, 5, 0.54f, 1.0f, 9323u);
            float ridge_fine = ridged2d_p(uu, vv, 32, 6, 4, 0.52f, 1.0f, 9413u);
            float scale_brk  = fbm2d_p(uu, vv, 10, 14, 3, 0.52f, 9497u);
            float micro      = fbm2d_p(u, v, 64, 16, 2, 0.55f, 9689u);

            float furrow = smoothstepf(0.14f, 0.72f, ridge_main * 0.68f + ridge_fine * 0.32f);
            float h = furrow * 0.62f + scale_brk * 0.24f + micro * 0.14f;

            t.height[i]   = clamp01(h);
            furrow_buf[i] = furrow;
        }
    }

    compute_cavity_ao(t.height, S, S, 2, 5, 4.2f, t.ao);
    height_to_normal_sobel(t.height, S, S, 20.0f, t.normal);

    for (int y = 0; y < S; y++) {
        for (int x = 0; x < S; x++) {
            size_t i = (size_t)y * (size_t)S + (size_t)x;
            float fr = furrow_buf[i];
            float ao = t.ao[i];
            float grit = periodic_hash01(x, y, S, S, 9871u);

            /* Warm cinnamon-brown inner pine bark inside crevices, weathered grey-brown outer plates */
            float r = lerpf(0.20f, 0.36f, fr) + (grit - 0.5f) * 0.035f;
            float g = lerpf(0.11f, 0.26f, fr) + (grit - 0.5f) * 0.030f;
            float b = lerpf(0.08f, 0.19f, fr) + (grit - 0.5f) * 0.025f;

            float shade = lerpf(0.42f, 1.0f, ao);
            float rough = lerpf(0.96f, 0.82f, fr) + (grit - 0.5f) * 0.05f;

            t.albedo[i * 3u + 0] = to_u8(r * shade);
            t.albedo[i * 3u + 1] = to_u8(g * shade);
            t.albedo[i * 3u + 2] = to_u8(b * shade);
            t.rough[i] = to_u8(clampf(rough, 0.78f, 0.98f));
        }
    }

    save_png_report("bark_pine_albedo.png", S, S, 2, t.albedo);
    save_png_report("bark_pine_normal.png", S, S, 2, t.normal);
    save_png_report("bark_pine_rough.png",  S, S, 0, t.rough);
    free(furrow_buf);
    free_tex(&t);
}

/* 10. CONCRETE TUNNEL (brutalist architectural formwork panels + tie-rod holes + vertical rain grime) */
static void gen_concrete_tunnel(void) {
    const int S = 512;
    TexBuf t = alloc_tex(S, S, 1);
    float *seam_buf  = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    float *grime_buf = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    float *tie_buf   = (float *)malloc((size_t)S * (size_t)S * sizeof(float));

    const int PX = 2; /* 2x2 large brutalist formwork panels */
    const int PY = 2;

    for (int y = 0; y < S; y++) {
        float v = (float)y / (float)S;
        for (int x = 0; x < S; x++) {
            float u = (float)x / (float)S;
            size_t i = (size_t)y * (size_t)S + (size_t)x;

            float pu = u * (float)PX;
            float pv = v * (float)PY;
            int ix = (int)floorf(pu);
            int iy = (int)floorf(pv);
            float fu = pu - (float)ix;
            float fv = pv - (float)iy;

            float panel_id = hash01(ix, iy, 10037u);
            float ex = fminf(fu, 1.0f - fu);
            float ey = fminf(fv, 1.0f - fv);
            float seam = 1.0f - smoothstepf(0.005f, 0.015f, fminf(ex, ey));

            /* Subtle recessed circular architectural tie-rod cone plugs (2x2 per panel) */
            float tie = 0.0f;
            float drip = 0.0f;
            static const float tx_pos[2] = { 0.22f, 0.78f };
            static const float ty_pos[2] = { 0.24f, 0.76f };
            for (int ty = 0; ty < 2; ty++) {
                for (int tx = 0; tx < 2; tx++) {
                    float ddx = fu - tx_pos[tx];
                    float ddy = fv - ty_pos[ty];
                    float d = sqrtf(ddx * ddx + ddy * ddy);
                    float hole = 1.0f - smoothstepf(0.008f, 0.020f, d);
                    if (hole > tie) tie = hole;
                    if (ddy > 0.0f && ddy < 0.22f) {
                        float td = expf(-powf(ddx / 0.014f, 2.0f)) * (1.0f - ddy / 0.22f);
                        if (td > drip) drip = td;
                    }
                }
            }

            /* Fine poured-concrete aggregate & sparse air-bubble pinholes */
            float macro = fbm2d_p(u, v, 4, 4, 4, 0.50f, 10247u);
            float micro = fbm2d_p(u, v, 32, 32, 3, 0.55f, 10453u);
            float ph = periodic_hash01(x, y, S, S, 10663u);
            float pore = (ph > 0.988f) ? ((ph - 0.988f) * 80.0f) : 0.0f;

            /* Subtle vertical rain-grime streaks (strictly periodic in u, v) */
            float streak_n = warped_fbm2d_p(u, v, 16, 2, 4, 0.52f, 0.04f, 8, 2, 10889u);
            float v_grad   = 0.55f + 0.45f * (0.5f + 0.5f * sinf(v * TWO_PI - 1.1f));
            float grime = clamp01(smoothstepf(0.38f, 0.80f, streak_n) * v_grad + drip * 0.45f * streak_n);

            float h = 0.62f + (panel_id - 0.5f) * 0.04f + (macro - 0.5f) * 0.08f
                    + (micro - 0.5f) * 0.08f - pore * 0.12f - seam * 0.28f - tie * 0.24f;

            t.height[i]  = clamp01(h);
            seam_buf[i]  = seam;
            grime_buf[i] = grime;
            tie_buf[i]   = tie;
        }
    }

    compute_cavity_ao(t.height, S, S, 1, 4, 2.8f, t.ao);
    height_to_normal_sobel(t.height, S, S, 11.5f, t.normal);

    for (int y = 0; y < S; y++) {
        for (int x = 0; x < S; x++) {
            size_t i = (size_t)y * (size_t)S + (size_t)x;
            float ao = t.ao[i];
            float sm = seam_buf[i];
            float gr = grime_buf[i];
            float ti = tie_buf[i];
            float h  = t.height[i];

            float base = 0.46f + (h - 0.60f) * 0.30f;
            float r = base * 0.99f;
            float g = base * 1.00f;
            float b = base * 1.02f;

            /* Subtle brownish-slate rain grime */
            r = lerpf(r, 0.24f, gr * 0.36f);
            g = lerpf(g, 0.24f, gr * 0.38f);
            b = lerpf(b, 0.23f, gr * 0.40f);

            /* Subtle formwork seams & recessed grey tie-rod cone plugs */
            float dark = ao * (1.0f - sm * 0.38f) * (1.0f - ti * 0.34f);
            float rough = 0.80f + (1.0f - h) * 0.14f - gr * 0.14f;

            t.albedo[i * 3u + 0] = to_u8(r * dark);
            t.albedo[i * 3u + 1] = to_u8(g * dark);
            t.albedo[i * 3u + 2] = to_u8(b * dark);
            t.rough[i] = to_u8(clampf(rough, 0.56f, 0.96f));
        }
    }

    save_png_report("concrete_tunnel_albedo.png", S, S, 2, t.albedo);
    save_png_report("concrete_tunnel_normal.png", S, S, 2, t.normal);
    save_png_report("concrete_tunnel_rough.png",  S, S, 0, t.rough);
    free(seam_buf); free(grime_buf); free(tie_buf);
    free_tex(&t);
}

/* 11. STUCCO WALL (subtle Mediterranean lime plaster micro-roughness) */
static void gen_stucco_wall(void) {
    const int S = 512;
    TexBuf t = alloc_tex(S, S, 0);

    for (int y = 0; y < S; y++) {
        float v = (float)y / (float)S;
        for (int x = 0; x < S; x++) {
            float u = (float)x / (float)S;
            size_t i = (size_t)y * (size_t)S + (size_t)x;

            float trowel = warped_fbm2d_p(u, v, 4, 4, 4, 0.48f, 0.12f, 4, 4, 11113u);
            float grain  = fbm2d_p(u, v, 32, 32, 3, 0.54f, 11317u);
            float sand   = periodic_hash01(x, y, S, S, 11527u);

            t.height[i] = clamp01(trowel * 0.44f + grain * 0.34f + sand * 0.22f);
        }
    }

    compute_cavity_ao(t.height, S, S, 1, 3, 1.8f, t.ao);
    height_to_normal_sobel(t.height, S, S, 7.2f, t.normal);

    for (int y = 0; y < S; y++) {
        for (int x = 0; x < S; x++) {
            size_t i = (size_t)y * (size_t)S + (size_t)x;
            float h  = t.height[i];
            float ao = t.ao[i];

            /* Warm sunlit Mediterranean lime plaster */
            float r = (0.76f + (h - 0.5f) * 0.10f) * lerpf(1.0f, ao, 0.35f);
            float g = (0.71f + (h - 0.5f) * 0.095f) * lerpf(1.0f, ao, 0.35f);
            float b = (0.63f + (h - 0.5f) * 0.085f) * lerpf(1.0f, ao, 0.35f);

            t.albedo[i * 3u + 0] = to_u8(r);
            t.albedo[i * 3u + 1] = to_u8(g);
            t.albedo[i * 3u + 2] = to_u8(b);
        }
    }

    save_png_report("stucco_wall_albedo.png", S, S, 2, t.albedo);
    save_png_report("stucco_wall_normal.png", S, S, 2, t.normal);
    free_tex(&t);
}

/* 12. TERRACOTTA ROOF (sinusoidal overlapping barrel roof tile geometry) */
static void gen_terracotta_roof(void) {
    const int S = 512;
    TexBuf t = alloc_tex(S, S, 0);
    const int COLS = 12;
    const int ROWS = 8;

    float *tile_id_buf = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    float *barrel_buf  = (float *)malloc((size_t)S * (size_t)S * sizeof(float));

    for (int y = 0; y < S; y++) {
        float v = (float)y / (float)S;
        for (int x = 0; x < S; x++) {
            float u = (float)x / (float)S;
            size_t i = (size_t)y * (size_t)S + (size_t)x;

            float pu = u * (float)COLS;
            float pv = v * (float)ROWS;
            int col = wrap_i((int)floorf(pu), COLS);
            int row = wrap_i((int)floorf(pv), ROWS);
            float fu = pu - floorf(pu);
            float fv = pv - floorf(pv);

            /* Barrel arch across width + overlapping vertical shingle ramp */
            float arch = sinf(fu * (float)M_PI);
            float barrel = powf(clamp01(arch), 0.72f);
            float overlap = 0.25f + 0.75f * (1.0f - fv);
            float lip_drop = smoothstepf(0.92f, 1.0f, fv);

            float clay = fbm2d_p(u, v, 16, 16, 3, 0.52f, 12011u);
            float grit = periodic_hash01(x, y, S, S, 12227u);
            float tid  = hash01(col, row, 12433u);

            float h = barrel * 0.68f + overlap * 0.24f - lip_drop * 0.28f
                    + (clay - 0.5f) * 0.06f + (grit - 0.5f) * 0.025f;

            t.height[i]    = clamp01(h);
            tile_id_buf[i] = tid;
            barrel_buf[i]  = barrel;
        }
    }

    compute_cavity_ao(t.height, S, S, 2, 5, 3.2f, t.ao);
    height_to_normal_sobel(t.height, S, S, 16.0f, t.normal);

    for (int y = 0; y < S; y++) {
        float v = (float)y / (float)S;
        for (int x = 0; x < S; x++) {
            float u = (float)x / (float)S;
            size_t i = (size_t)y * (size_t)S + (size_t)x;
            float tid = tile_id_buf[i];
            float br  = barrel_buf[i];
            float ao  = t.ao[i];
            float patina = fbm2d_p(u, v, 8, 8, 3, 0.52f, 12611u);

            /* Kiln-fired sun-baked terracotta clay variation */
            float r = (0.58f + (tid - 0.5f) * 0.14f + br * 0.09f) * lerpf(1.0f, ao, 0.72f);
            float g = (0.28f + (tid - 0.5f) * 0.08f + br * 0.06f) * lerpf(1.0f, ao, 0.72f);
            float b = (0.18f + (tid - 0.5f) * 0.05f + br * 0.03f) * lerpf(1.0f, ao, 0.72f);

            /* Subtle dark weathered dust inside valleys */
            float moss = (1.0f - br) * smoothstepf(0.45f, 0.80f, patina) * 0.25f;
            r = lerpf(r, 0.22f, moss);
            g = lerpf(g, 0.18f, moss);
            b = lerpf(b, 0.13f, moss);

            t.albedo[i * 3u + 0] = to_u8(r);
            t.albedo[i * 3u + 1] = to_u8(g);
            t.albedo[i * 3u + 2] = to_u8(b);
        }
    }

    save_png_report("terracotta_roof_albedo.png", S, S, 2, t.albedo);
    save_png_report("terracotta_roof_normal.png", S, S, 2, t.normal);
    free(tile_id_buf); free(barrel_buf);
    free_tex(&t);
}

/* 13. WATER NORMAL (seamless dual-frequency ocean wave ripple normal map) */
static void gen_water_normal(void) {
    const int S = 512;
    float *h = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    uint8_t *nrm = (uint8_t *)malloc((size_t)S * (size_t)S * 3u);

    /* Integer periodic wave vectors guarantee exact seamless tiling */
    typedef struct { float kx, ky, amp, phase, sharp; } Wave;
    static const Wave waves[10] = {
        /* Primary ocean swell band */
        {  3.0f,  2.0f, 0.28f, 0.00f, 1.5f },
        { -2.0f,  4.0f, 0.22f, 1.15f, 1.4f },
        {  5.0f, -3.0f, 0.16f, 2.40f, 1.35f },
        { -4.0f, -5.0f, 0.11f, 0.70f, 1.3f },
        /* High-frequency capillary cross-ripples */
        {  9.0f,  7.0f, 0.068f, 1.80f, 1.2f },
        { -8.0f, 11.0f, 0.056f, 3.10f, 1.2f },
        { 13.0f, -6.0f, 0.044f, 0.50f, 1.15f },
        { 15.0f, 12.0f, 0.032f, 2.20f, 1.1f },
        {-17.0f,  9.0f, 0.024f, 4.10f, 1.0f },
        { 21.0f,-14.0f, 0.018f, 5.05f, 1.0f }
    };

    for (int y = 0; y < S; y++) {
        float v = (float)y / (float)S;
        for (int x = 0; x < S; x++) {
            float u = (float)x / (float)S;
            float sum = 0.0f;
            for (int k = 0; k < 10; k++) {
                float p = (waves[k].kx * u + waves[k].ky * v) * TWO_PI + waves[k].phase;
                float s = sinf(p) * 0.5f + 0.5f;
                sum += powf(s, waves[k].sharp) * waves[k].amp;
            }
            /* Subtle periodic micro-chop */
            float chop = fbm2d_p(u, v, 16, 16, 3, 0.50f, 13001u);
            h[(size_t)y * (size_t)S + (size_t)x] = clamp01(sum * 0.92f + chop * 0.08f);
        }
    }

    height_to_normal_sobel(h, S, S, 13.5f, nrm);
    save_png_report("water_normal.png", S, S, 2, nrm);
    free(h);
    free(nrm);
}

/* 14. CORRUGATED STEEL (sharp ribbed metallic garage shutter) */
static void gen_corrugated_steel(void) {
    const int S = 512;
    TexBuf t = alloc_tex(S, S, 0);
    const int SLATS = 16;
    float *groove_buf = (float *)malloc((size_t)S * (size_t)S * sizeof(float));

    for (int y = 0; y < S; y++) {
        float v = (float)y / (float)S;
        for (int x = 0; x < S; x++) {
            float u = (float)x / (float)S;
            size_t i = (size_t)y * (size_t)S + (size_t)x;

            float sv = v * (float)SLATS;
            float fv = sv - floorf(sv);

            /* Crisp trapezoidal roll-up shutter slat profile with interlock seam groove */
            float seam = 1.0f - smoothstepf(0.02f, 0.07f, fminf(fv, 1.0f - fv));
            float rib_up   = smoothstepf(0.14f, 0.24f, fv);
            float rib_down = 1.0f - smoothstepf(0.76f, 0.86f, fv);
            float flat_rib = rib_up * rib_down;
            float crown    = 0.88f + 0.12f * sinf(clamp01((fv - 0.14f) / 0.72f) * (float)M_PI);

            /* Horizontal brushed metal grain + subtle vertical dust streak */
            float brush = fbm2d_p(u, v, 4, 64, 2, 0.50f, 14011u);
            float grime = fbm2d_p(u, v, 8, 4, 3, 0.50f, 14221u);

            float h = 0.22f + flat_rib * 0.62f * crown - seam * 0.20f + (brush - 0.5f) * 0.025f;
            t.height[i]   = clamp01(h);
            groove_buf[i] = clamp01(seam + (1.0f - flat_rib) * 0.45f * (0.5f + 0.5f * grime));
        }
    }

    compute_cavity_ao(t.height, S, S, 1, 3, 2.8f, t.ao);
    height_to_normal_sobel(t.height, S, S, 16.5f, t.normal);

    for (int y = 0; y < S; y++) {
        float v = (float)y / (float)S;
        for (int x = 0; x < S; x++) {
            float u = (float)x / (float)S;
            size_t i = (size_t)y * (size_t)S + (size_t)x;
            float h  = t.height[i];
            float ao = t.ao[i];
            float gr = groove_buf[i];
            float spangle = fbm2d_p(u, v, 16, 16, 2, 0.50f, 14431u);

            float metal = (0.48f + h * 0.18f + (spangle - 0.5f) * 0.05f) * lerpf(1.0f, ao, 0.62f);
            float r = lerpf(metal * 0.96f, 0.26f, gr * 0.22f);
            float g = lerpf(metal * 0.99f, 0.27f, gr * 0.22f);
            float b = lerpf(metal * 1.04f, 0.29f, gr * 0.22f);

            t.albedo[i * 3u + 0] = to_u8(r);
            t.albedo[i * 3u + 1] = to_u8(g);
            t.albedo[i * 3u + 2] = to_u8(b);
        }
    }

    save_png_report("corrugated_steel_albedo.png", S, S, 2, t.albedo);
    save_png_report("corrugated_steel_normal.png", S, S, 2, t.normal);
    free(groove_buf);
    free_tex(&t);
}

/* 15. SMOKE PUFF (crisp Gaussian-fBM volumetric RGBA sprite) */
static void gen_smoke_puff(void) {
    const int S = 256;
    uint8_t *rgba = (uint8_t *)malloc((size_t)S * (size_t)S * 4u);
    if (!rgba) {
        fprintf(stderr, "OOM in gen_smoke_puff\n");
        exit(1);
    }

    for (int y = 0; y < S; y++) {
        float v = ((float)y + 0.5f) / (float)S;
        float dy = (v - 0.5f) * 2.0f;
        for (int x = 0; x < S; x++) {
            float u = ((float)x + 0.5f) / (float)S;
            float dx = (u - 0.5f) * 2.0f;
            float dist2 = dx * dx + dy * dy;
            float dist = sqrtf(dist2);

            float f = warped_fbm2d_p(u, v, 4, 4, 4, 0.52f, 0.14f, 4, 4, 15013u);
            float gauss = expf(-dist2 * 3.1f);
            float edge_fade = 1.0f - smoothstepf(0.68f, 0.98f, dist);

            float alpha = clamp01(gauss * edge_fade * (0.42f + f * 0.95f));
            /* Soft top-lit volumetric shading with subtle cool blue-grey core */
            float lit = clamp01(0.76f + (-dy * 0.16f) + f * 0.22f);
            float r = lit * 0.96f;
            float g = lit * 0.98f;
            float b = clamp01(lit * 1.02f);

            size_t i = ((size_t)y * (size_t)S + (size_t)x) * 4u;
            rgba[i + 0] = to_u8(r);
            rgba[i + 1] = to_u8(g);
            rgba[i + 2] = to_u8(b);
            rgba[i + 3] = to_u8(alpha);
        }
    }

    save_png_report("smoke_puff.png", S, S, 6, rgba);
    free(rgba);
}

/* 16. ICE CRYSTAL (translucent crisp pale blue-white faceted Voronoi fracture ice) */
static void gen_ice_crystal(void) {
    const int S = 512;
    TexBuf t = alloc_tex(S, S, 1);
    float *facet_nx = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    float *facet_ny = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    float *crack_buf = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    float *cell_buf  = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    float *frost_buf = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    if (!facet_nx || !facet_ny || !crack_buf || !cell_buf || !frost_buf) {
        fprintf(stderr, "OOM in gen_ice_crystal\n");
        exit(1);
    }

    for (int y = 0; y < S; y++) {
        float v = (float)y / (float)S;
        for (int x = 0; x < S; x++) {
            float u = (float)x / (float)S;
            size_t i = (size_t)y * (size_t)S + (size_t)x;

            /* Very subtle warp so crystal cleavage lines stay razor-crisp, not rubbery */
            float wu = u + (fbm2d_p(u, v, 8, 8, 2, 0.50f, 16001u) - 0.5f) * 0.012f;
            float wv = v + (fbm2d_p(u, v, 8, 8, 2, 0.50f, 16091u) - 0.5f) * 0.012f;

            /* Primary macro crystal plates + secondary internal fracture shards */
            WorleyFacetRes w1 = worley_facet2d_p(wu, wv, 7, 7, 0.88f, 16183u);
            WorleyFacetRes w2 = worley_facet2d_p(wu, wv, 15, 15, 0.90f, 16301u);

            /* Deterministic per-facet tilted plane orientation */
            float ang1 = w1.cell_id * TWO_PI;
            float tilt1 = 0.24f + 0.34f * fractf_pos(w1.cell_id * 7.31f);
            float tx1 = cosf(ang1) * tilt1;
            float ty1 = sinf(ang1) * tilt1;

            float ang2 = w2.cell_id * TWO_PI + 1.1f;
            float tilt2 = 0.14f + 0.22f * fractf_pos(w2.cell_id * 11.17f);
            float tx2 = cosf(ang2) * tilt2;
            float ty2 = sinf(ang2) * tilt2;

            /* Blend secondary internal shard planes smoothly where w1 is broad */
            float shard_mix = 0.28f + 0.22f * fractf_pos(w1.cell_id * 3.73f);
            facet_nx[i] = tx1 * 0.72f + tx2 * shard_mix;
            facet_ny[i] = ty1 * 0.72f + ty2 * shard_mix;

            /* Crisp primary fracture cleavage lines modulated organically by frost (less uniform mesh) */
            float edge_var = 0.52f + 0.65f * fbm2d_p(u, v, 12, 12, 3, 0.55f, 16363u);
            float c1 = (1.0f - smoothstepf(0.005f, 0.036f * edge_var, w1.edge)) * (0.58f + 0.42f * edge_var);
            float c1_halo = (1.0f - smoothstepf(0.010f, 0.145f, w1.edge)) * 0.42f * edge_var;
            float c2_mask = smoothstepf(0.38f, 0.80f, fractf_pos(w1.cell_id * 5.91f));
            float c2 = (1.0f - smoothstepf(0.004f, 0.030f, w2.edge)) * (0.30f + 0.70f * c2_mask);
            float crack = clamp01(c1 + c2 * 0.58f);

            /* Fine crystalline conchoidal ripples, trapped air frost & micro-scratches */
            float frost = warped_fbm2d_p(u, v, 8, 8, 4, 0.52f, 0.05f, 6, 6, 16451u);
            float micro = fbm2d_p(u, v, 32, 32, 3, 0.52f, 16603u);
            float scratch_n = ridged2d_p(u, v, 24, 6, 3, 0.50f, 1.0f, 16741u);
            float scratch = smoothstepf(0.76f, 0.96f, scratch_n) * 0.55f;
            float bubble_h = periodic_hash01(x, y, S, S, 16889u);
            float bubble = (bubble_h > 0.992f) ? ((bubble_h - 0.992f) * 120.0f) : 0.0f;

            /* Continuous height for fracture bevels & micro relief (facet tilts blended cleanly into normal) */
            float h = 0.62f + (w1.cell_id - 0.5f) * 0.10f + (w2.cell_id - 0.5f) * 0.05f
                    + (micro - 0.5f) * 0.07f + (frost - 0.5f) * 0.04f
                    - c1 * 0.24f - c2 * 0.14f - scratch * 0.04f;
            t.height[i] = clamp01(h);
            crack_buf[i] = clamp01(crack + scratch * 0.25f);
            cell_buf[i] = w1.cell_id * 0.65f + w2.cell_id * 0.35f;
            frost_buf[i] = clamp01(c1_halo + frost * 0.42f + bubble * 0.40f + scratch * 0.32f);
        }
    }

    compute_cavity_ao(t.height, S, S, 1, 3, 2.2f, t.ao);
    height_to_normal_sobel(t.height, S, S, 14.0f, t.normal);

    /* Blend analytical flat tilted crystalline facet normals into Sobel edge/micro normals */
    for (int y = 0; y < S; y++) {
        for (int x = 0; x < S; x++) {
            size_t i = (size_t)y * (size_t)S + (size_t)x;
            float snx = ((float)t.normal[i * 3u + 0] / 255.0f) * 2.0f - 1.0f;
            float sny = ((float)t.normal[i * 3u + 1] / 255.0f) * 2.0f - 1.0f;
            float snz = ((float)t.normal[i * 3u + 2] / 255.0f) * 2.0f - 1.0f;

            float nx = snx * 0.72f - facet_nx[i] * 0.85f;
            float ny = sny * 0.72f + facet_ny[i] * 0.85f;
            float nz = snz * 0.78f + 0.55f;
            float inv = 1.0f / sqrtf(nx * nx + ny * ny + nz * nz);
            t.normal[i * 3u + 0] = to_u8(nx * inv * 0.5f + 0.5f);
            t.normal[i * 3u + 1] = to_u8(ny * inv * 0.5f + 0.5f);
            t.normal[i * 3u + 2] = to_u8(nz * inv * 0.5f + 0.5f);
        }
    }

    for (int y = 0; y < S; y++) {
        for (int x = 0; x < S; x++) {
            size_t i = (size_t)y * (size_t)S + (size_t)x;
            float cr = crack_buf[i];
            float cid = cell_buf[i];
            float fr = frost_buf[i];
            float ao = t.ao[i];

            /* Translucent crisp pale glacial blue-white (zero neon purple) */
            float r = lerpf(0.58f, 0.76f, cid) + fr * 0.14f;
            float g = lerpf(0.78f, 0.89f, cid) + fr * 0.08f;
            float b = lerpf(0.90f, 0.96f, cid) + fr * 0.03f;

            /* Bright internal total-reflection frost along crisp fracture cleavage planes */
            r = lerpf(r, 0.93f, cr * 0.84f);
            g = lerpf(g, 0.97f, cr * 0.82f);
            b = lerpf(b, 0.995f, cr * 0.80f);

            /* Subtle depth shadowing inside deepest fractures (kept crisp & icy, never muddy) */
            float shade = lerpf(0.84f, 1.0f, ao);
            r = clamp01(r * shade);
            g = clamp01(g * shade);
            b = clamp01(b * lerpf(shade, 1.0f, 0.35f));

            /* Strictly glossy glacial ice roughness: 0.08 (clear plane) .. 0.38 (frosted crack) */
            float rough = 0.085f + (1.0f - cid) * 0.045f + fr * 0.11f + cr * 0.16f;
            rough = clampf(rough, 0.08f, 0.38f);

            t.albedo[i * 3u + 0] = to_u8(r);
            t.albedo[i * 3u + 1] = to_u8(g);
            t.albedo[i * 3u + 2] = to_u8(b);
            t.rough[i] = to_u8(rough);
        }
    }

    save_png_report("ice_crystal_albedo.png", S, S, 2, t.albedo);
    save_png_report("ice_crystal_normal.png", S, S, 2, t.normal);
    save_png_report("ice_crystal_rough.png",  S, S, 0, t.rough);
    free(facet_nx); free(facet_ny); free(crack_buf); free(cell_buf); free(frost_buf);
    free_tex(&t);
}

/* 17. PRISON CONCRETE (heavy weathered poured formwork concrete, grey-olive matte 0.78..0.95) */
static void gen_prison_concrete(void) {
    const int S = 512;
    TexBuf t = alloc_tex(S, S, 1);
    float *seam_buf  = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    float *grime_buf = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    float *tie_buf   = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    float *moss_buf  = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    if (!seam_buf || !grime_buf || !tie_buf || !moss_buf) {
        fprintf(stderr, "OOM in gen_prison_concrete\n");
        exit(1);
    }

    const int PX = 2; /* Heavy monolithic cast-in-place detention wall panels */
    const int PY = 2;

    for (int y = 0; y < S; y++) {
        float v = (float)y / (float)S;
        for (int x = 0; x < S; x++) {
            float u = (float)x / (float)S;
            size_t i = (size_t)y * (size_t)S + (size_t)x;

            float pu = u * (float)PX;
            float pv = v * (float)PY;
            int ix = (int)floorf(pu);
            int iy = (int)floorf(pv);
            float fu = pu - (float)ix;
            float fv = pv - (float)iy;

            float panel_id = hash01(wrap_i(ix, PX), wrap_i(iy, PY), 17011u);
            float ex = fminf(fu, 1.0f - fu);
            float ey = fminf(fv, 1.0f - fv);
            float seam_d = fminf(ex, ey);
            float seam = 1.0f - smoothstepf(0.006f, 0.016f, seam_d);
            float seam_bev = smoothstepf(0.009f, 0.026f, seam_d);

            /* Subtle horizontal formwork board-grain impressions inside each panel */
            float boards = sinf(fv * TWO_PI * 6.0f + panel_id * 1.5f) * 0.5f + 0.5f;
            float board_grain = fbm2d_p(u, v, 8, 48, 2, 0.50f, 17123u);
            float board_line = 1.0f - smoothstepf(0.00f, 0.042f, fminf(fractf_pos(fv * 6.0f), 1.0f - fractf_pos(fv * 6.0f)));

            /* Subtle recessed mortar-plugged tie-rod cone indents (3x2 grid per panel) + drips */
            float tie = 0.0f;
            float tie_ring = 0.0f;
            float drip = 0.0f;
            static const float tx_pos[3] = { 0.18f, 0.50f, 0.82f };
            static const float ty_pos[2] = { 0.26f, 0.74f };
            for (int ty = 0; ty < 2; ty++) {
                for (int tx = 0; tx < 3; tx++) {
                    float ddx = fu - tx_pos[tx];
                    float ddy = fv - ty_pos[ty];
                    float d = sqrtf(ddx * ddx + ddy * ddy);
                    float hole = 1.0f - smoothstepf(0.006f, 0.015f, d);
                    float ring = (1.0f - smoothstepf(0.014f, 0.025f, d)) * (1.0f - hole);
                    if (hole > tie) tie = hole;
                    if (ring > tie_ring) tie_ring = ring;
                    if (ddy > 0.0f && ddy < 0.34f) {
                        float td = expf(-powf(ddx / 0.018f, 2.0f)) * (1.0f - ddy / 0.34f);
                        if (td > drip) drip = td;
                    }
                }
            }

            /* Rich poured aggregate mottling, bughole air pores & subtle weathering */
            float macro = warped_fbm2d_p(u, v, 4, 4, 4, 0.52f, 0.09f, 4, 4, 17291u);
            float mid   = fbm2d_p(u, v, 12, 12, 3, 0.54f, 17443u);
            float micro = fbm2d_p(u, v, 48, 48, 2, 0.55f, 17609u);
            float ph = periodic_hash01(x, y, S, S, 17761u);
            float pore = (ph > 0.980f) ? ((ph - 0.980f) * 35.0f) : 0.0f;

            /* Heavy vertical rain-streak weathering & damp olive mineral runoff */
            float streak1 = warped_fbm2d_p(u, v, 14, 2, 4, 0.54f, 0.055f, 6, 2, 17911u);
            float streak2 = fbm2d_p(u, v, 28, 4, 3, 0.54f, 18061u);
            float edge_damp = (1.0f - smoothstepf(0.0f, 0.18f, ey)) * 0.72f;
            float grime = clamp01(smoothstepf(0.28f, 0.74f, streak1 * 0.65f + streak2 * 0.35f) * (0.68f + 0.32f * edge_damp)
                                  + drip * 0.52f * (0.50f + 0.50f * streak1));
            float moss = clamp01((edge_damp + smoothstepf(0.50f, 0.84f, macro) * 0.45f) * smoothstepf(0.32f, 0.72f, streak1));

            float h = 0.64f + (panel_id - 0.5f) * 0.06f
                    + (macro - 0.5f) * 0.12f + (mid - 0.5f) * 0.08f + (micro - 0.5f) * 0.075f
                    + (boards - 0.5f) * 0.018f + (board_grain - 0.5f) * 0.025f - board_line * 0.025f
                    - pore * 0.11f - tie * 0.22f - tie_ring * 0.05f;
            h = lerpf(0.32f + (micro - 0.5f) * 0.05f, h, seam_bev * (1.0f - seam * 0.80f));

            t.height[i]  = clamp01(h);
            seam_buf[i]  = seam;
            grime_buf[i] = grime;
            tie_buf[i]   = tie;
            moss_buf[i]  = moss;
        }
    }

    compute_cavity_ao(t.height, S, S, 1, 4, 3.0f, t.ao);
    height_to_normal_sobel(t.height, S, S, 13.0f, t.normal);

    for (int y = 0; y < S; y++) {
        for (int x = 0; x < S; x++) {
            size_t i = (size_t)y * (size_t)S + (size_t)x;
            float ao = t.ao[i];
            float sm = seam_buf[i];
            float gr = grime_buf[i];
            float ti = tie_buf[i];
            float ms = moss_buf[i];
            float h  = t.height[i];
            float grit = periodic_hash01(x, y, S, S, 18211u);

            /* Heavy utilitarian grey-olive poured concrete palette */
            float base = 0.42f + (h - 0.60f) * 0.34f + (grit - 0.5f) * 0.032f;
            float r = base * 0.96f;
            float g = base * 0.99f;
            float b = base * 0.91f;

            /* Rain-streak soot & iron-olive runoff */
            r = lerpf(r, 0.21f, gr * 0.50f);
            g = lerpf(g, 0.22f, gr * 0.48f);
            b = lerpf(b, 0.19f, gr * 0.52f);

            /* Subtle weathered olive lichen/dampness near horizontal joints */
            r = lerpf(r, 0.22f, ms * 0.34f);
            g = lerpf(g, 0.25f, ms * 0.34f);
            b = lerpf(b, 0.18f, ms * 0.36f);

            /* Recessed mortar-filled seams & tie-rod plugs (subtle, NOT black polka dots) */
            float dark = lerpf(0.64f, 1.0f, ao) * (1.0f - sm * 0.30f) * (1.0f - ti * 0.24f);
            r *= dark; g *= dark; b *= dark;

            /* Strictly matte weathered concrete roughness: 0.78..0.95 */
            float rough = 0.84f + (1.0f - h) * 0.10f + sm * 0.05f + ms * 0.04f - gr * 0.06f + (grit - 0.5f) * 0.05f;
            rough = clampf(rough, 0.78f, 0.95f);

            t.albedo[i * 3u + 0] = to_u8(r);
            t.albedo[i * 3u + 1] = to_u8(g);
            t.albedo[i * 3u + 2] = to_u8(b);
            t.rough[i] = to_u8(rough);
        }
    }

    save_png_report("prison_concrete_albedo.png", S, S, 2, t.albedo);
    save_png_report("prison_concrete_normal.png", S, S, 2, t.normal);
    save_png_report("prison_concrete_rough.png",  S, S, 0, t.rough);
    free(seam_buf); free(grime_buf); free(tie_buf); free(moss_buf);
    free_tex(&t);
}

/* 18. OFFROAD MUD (warm Mediterranean ochre packed dirt/gravel ruts & angular crushed aggregate) */
static void gen_offroad_mud(void) {
    const int S = 512;
    TexBuf t = alloc_tex(S, S, 1);
    float *rut_buf   = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    float *gravel_bf = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    float *chip_buf  = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    float *moist_buf = (float *)malloc((size_t)S * (size_t)S * sizeof(float));
    if (!rut_buf || !gravel_bf || !chip_buf || !moist_buf) {
        fprintf(stderr, "OOM in gen_offroad_mud\n");
        exit(1);
    }

    for (int y = 0; y < S; y++) {
        float v = (float)y / (float)S;
        for (int x = 0; x < S; x++) {
            float u = (float)x / (float)S;
            size_t i = (size_t)y * (size_t)S + (size_t)x;

            /* Gentle warped periodic longitudinal tire/erosion ruts along V */
            float uw = u + (fbm2d_p(u, v, 2, 4, 3, 0.50f, 19009u) - 0.5f) * 0.055f;
            float r1 = expf(-powf((fractf_pos(uw) - 0.27f) / 0.105f, 2.0f));
            float r2 = expf(-powf((fractf_pos(uw) - 0.73f) / 0.105f, 2.0f));
            float rut_mod = 0.70f + 0.30f * fbm2d_p(u, v, 2, 6, 3, 0.52f, 19157u);
            float rut = clamp01((r1 + r2) * rut_mod);

            /* Subtle compacted berm ridge lips flanking tire ruts */
            float lip1 = expf(-powf((fabsf(fractf_pos(uw) - 0.27f) - 0.125f) / 0.036f, 2.0f));
            float lip2 = expf(-powf((fabsf(fractf_pos(uw) - 0.73f) - 0.125f) / 0.036f, 2.0f));
            float lip = clamp01((lip1 + lip2) * rut_mod);

            /* Layered organic domain-warped soil strata & erosion rivulets */
            float macro = warped_fbm2d_p(u, v, 4, 4, 4, 0.54f, 0.11f, 4, 4, 19301u);
            float mid   = warped_fbm2d_p(u, v, 14, 12, 4, 0.55f, 0.035f, 10, 10, 19463u);
            float micro = fbm2d_p(u, v, 48, 48, 3, 0.58f, 19609u);
            float grit  = periodic_hash01(x, y, S, S, 19753u);
            float coarse_grit = periodic_hash01(x >> 1, y >> 1, S >> 1, S >> 1, 19813u);

            /* Crushed angular gravel aggregate via domain-warped multi-scale ridged/cellular relief (NO round dots!) */
            float wu_g = u + (fbm2d_p(u, v, 20, 20, 3, 0.55f, 19891u) - 0.5f) * 0.024f;
            float wv_g = v + (fbm2d_p(u, v, 20, 20, 3, 0.55f, 19963u) - 0.5f) * 0.024f;
            WorleyRes wg1 = worley2d_p(wu_g, wv_g, 24, 24, 0.92f, 20029u);
            float shard1 = smoothstepf(0.05f, 0.24f, wg1.edge) * smoothstepf(0.45f, 0.85f, wg1.cell_id);

            float wu_g2 = u + (fbm2d_p(u, v, 36, 36, 2, 0.55f, 20113u) - 0.5f) * 0.014f;
            float wv_g2 = v + (fbm2d_p(u, v, 36, 36, 2, 0.55f, 20183u) - 0.5f) * 0.014f;
            WorleyRes wg2 = worley2d_p(wu_g2, wv_g2, 46, 46, 0.94f, 20261u);
            float shard2 = smoothstepf(0.04f, 0.22f, wg2.edge) * smoothstepf(0.35f, 0.78f, wg2.cell_id);

            /* Mask aggregate naturally onto dusty crests/shoulders & loose patches */
            float shoulder = lerpf(1.0f, 0.30f, rut) + lip * 0.32f;
            float gravel_patch = smoothstepf(0.34f, 0.76f, mid) * shoulder;
            float gravel = clamp01((shard1 * 0.65f + shard2 * 0.55f) * gravel_patch);
            float fine_chips = smoothstepf(0.62f, 0.95f, coarse_grit * 0.60f + micro * 0.40f) * shoulder;

            /* Subtle elongated tread striations inside compacted clay ruts */
            float tread = (sinf(v * TWO_PI * 18.0f + mid * 3.0f) * 0.5f + 0.5f) * rut * 0.022f;
            float moist = clamp01(rut * 0.60f + smoothstepf(0.58f, 0.28f, macro) * 0.40f);

            float h = 0.46f + (macro - 0.5f) * 0.16f + (mid - 0.5f) * 0.14f + (micro - 0.5f) * 0.11f
                    + (grit - 0.5f) * 0.075f - rut * 0.22f + lip * 0.10f + tread
                    + gravel * 0.16f + fine_chips * 0.09f;

            t.height[i]  = clamp01(h);
            rut_buf[i]   = rut;
            gravel_bf[i] = gravel;
            chip_buf[i]  = clamp01(fine_chips * 0.7f + (wg1.cell_id * 0.5f + wg2.cell_id * 0.5f) * gravel);
            moist_buf[i] = moist;
        }
    }

    compute_cavity_ao(t.height, S, S, 1, 4, 2.8f, t.ao);
    height_to_normal_sobel(t.height, S, S, 15.5f, t.normal);

    for (int y = 0; y < S; y++) {
        for (int x = 0; x < S; x++) {
            size_t i = (size_t)y * (size_t)S + (size_t)x;
            float h   = t.height[i];
            float ao  = t.ao[i];
            float rut = rut_buf[i];
            float grv = gravel_bf[i];
            float chp = chip_buf[i];
            float mst = moist_buf[i];
            float grit = periodic_hash01(x, y, S, S, 20399u);

            /* Warm Mediterranean sunlit canyon ochre / dry baked clay palette */
            float r = lerpf(0.42f, 0.58f, clamp01(h + 0.10f)) + (grit - 0.5f) * 0.055f;
            float g = lerpf(0.30f, 0.43f, clamp01(h + 0.10f)) + (grit - 0.5f) * 0.045f;
            float b = lerpf(0.18f, 0.27f, clamp01(h + 0.10f)) + (grit - 0.5f) * 0.032f;

            /* Slightly darker compacted damp clay inside tire ruts */
            r = lerpf(r, 0.30f, mst * 0.54f);
            g = lerpf(g, 0.21f, mst * 0.54f);
            b = lerpf(b, 0.135f, mst * 0.54f);

            /* Natural low-contrast pale limestone dust & warm terracotta gravel flecks (NO polka dots!) */
            float dust_mix = clamp01(grv * 0.46f + chp * 0.22f);
            r = lerpf(r, 0.62f, dust_mix * 0.52f);
            g = lerpf(g, 0.51f, dust_mix * 0.52f);
            b = lerpf(b, 0.37f, dust_mix * 0.52f);

            /* Occasional tiny dark basalt mineral grit speck */
            float dark_speck = (grit > 0.94f) ? ((grit - 0.94f) * 14.0f) : 0.0f;
            r = lerpf(r, 0.22f, dark_speck * 0.55f);
            g = lerpf(g, 0.18f, dark_speck * 0.55f);
            b = lerpf(b, 0.14f, dark_speck * 0.55f);

            float shade = lerpf(0.58f, 1.0f, ao);
            r *= shade; g *= shade; b *= shade;

            /* Roughness: dusty crests 0.86..0.95, compacted clay ruts 0.62..0.74, mineral grit 0.60..0.74 */
            float rough = 0.89f - rut * 0.22f - mst * 0.08f - grv * 0.14f + (grit - 0.5f) * 0.07f;

            t.albedo[i * 3u + 0] = to_u8(r);
            t.albedo[i * 3u + 1] = to_u8(g);
            t.albedo[i * 3u + 2] = to_u8(b);
            t.rough[i] = to_u8(clampf(rough, 0.58f, 0.96f));
        }
    }

    save_png_report("offroad_mud_albedo.png", S, S, 2, t.albedo);
    save_png_report("offroad_mud_normal.png", S, S, 2, t.normal);
    save_png_report("offroad_mud_rough.png",  S, S, 0, t.rough);
    free(rut_buf); free(gravel_bf); free(chip_buf); free(moist_buf);
    free_tex(&t);
}

/* ============================================================================
 * 6. ENTRY POINT
 * ============================================================================ */

static double now_sec(void) {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (double)ts.tv_sec + (double)ts.tv_nsec * 1e-9;
}

static int want_tex(const char *filter, const char *name) {
    if (!filter || filter[0] == '\0') return 1;
    const char *p = filter;
    size_t nlen = strlen(name);
    while (*p) {
        const char *comma = strchr(p, ',');
        size_t tok_len = comma ? (size_t)(comma - p) : strlen(p);
        if (tok_len == nlen && strncmp(p, name, nlen) == 0) return 1;
        if (!comma) break;
        p = comma + 1;
    }
    return 0;
}

int main(int argc, char **argv) {
    const char *only = NULL;
    if (argc >= 2 && argv[1][0] != '\0') {
        g_out_dir = argv[1];
    } else {
        /* Probe relative directory first so binary works from repo root or anywhere */
        FILE *test = fopen("public/textures/asphalt_dry_albedo.png", "rb");
        if (test) {
            fclose(test);
            g_out_dir = "public/textures";
        } else {
            g_out_dir = "/home/antigravity/neo-kyoto-horizon/public/textures";
        }
    }
    if (argc >= 4 && strcmp(argv[2], "--only") == 0) {
        only = argv[3];
    }

    double t0 = now_sec();
    printf("[texgen] C99 Procedural PBR Synthesis Engine\n");
    printf("[texgen] Output directory: %s\n", g_out_dir);
    if (only) printf("[texgen] Filter: %s\n", only);

    if (want_tex(only, "asphalt_dry"))     gen_asphalt(0);
    if (want_tex(only, "asphalt_alpine"))  gen_asphalt(1);
    if (want_tex(only, "cliff_rock"))      gen_cliff_rock();
    if (want_tex(only, "stone_masonry"))   gen_stone_masonry();
    if (want_tex(only, "grass_scrub"))     gen_grass_scrub();
    if (want_tex(only, "snow_ground"))     gen_snow_ground();
    if (want_tex(only, "carbon_weave"))    gen_carbon_weave();
    if (want_tex(only, "brake_rotor"))     gen_brake_rotor();
    if (want_tex(only, "bark_pine"))       gen_bark_pine();
    if (want_tex(only, "concrete_tunnel")) gen_concrete_tunnel();
    if (want_tex(only, "stucco_wall"))     gen_stucco_wall();
    if (want_tex(only, "terracotta_roof")) gen_terracotta_roof();
    if (want_tex(only, "water_normal"))    gen_water_normal();
    if (want_tex(only, "corrugated_steel")) gen_corrugated_steel();
    if (want_tex(only, "smoke_puff"))      gen_smoke_puff();
    if (want_tex(only, "ice_crystal"))     gen_ice_crystal();
    if (want_tex(only, "prison_concrete")) gen_prison_concrete();
    if (want_tex(only, "offroad_mud"))     gen_offroad_mud();

    double elapsed = now_sec() - t0;
    printf("[texgen] Complete: %d PNG files written (%.2f MB) in %.3f s\n",
           g_total_files, (double)g_total_bytes / (1024.0 * 1024.0), elapsed);
    return 0;
}
