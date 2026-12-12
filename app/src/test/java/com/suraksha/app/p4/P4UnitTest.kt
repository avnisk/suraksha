package com.suraksha.app.p4

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class P4UnitTest {

    @Test
    fun phoneValidation_acceptsValidE164AndRejectsInvalid() {
        assertTrue(isValidE164Phone("+919876543210"))
        assertTrue(isValidE164Phone(" +14155552671 "))
        assertFalse(isValidE164Phone("9876543210"))
        assertFalse(isValidE164Phone("+01234567"))
        assertFalse(isValidE164Phone("+91"))
        assertFalse(isValidE164Phone("invalid"))
    }

    @Test
    fun coordinateValidation_checksBounds() {
        assertNotNull(parseCoordinate("12.9716", "77.5946"))
        assertNull(parseCoordinate("91.0", "77.5946"))
        assertNull(parseCoordinate("12.97", "181.0"))
        assertNull(parseCoordinate("abc", "77.59"))
    }

    @Test
    fun parseRoutesResponse_parsesSampleFixture() {
        val stream = javaClass.classLoader!!.getResourceAsStream("routes_suggest_sample.json")
            ?: error("Missing routes_suggest_sample.json")
        val raw = stream.bufferedReader(Charsets.UTF_8).use { it.readText() }

        val parsed = parseRoutesResponse(raw)
        assertEquals(2, parsed.routes.size)
        assertEquals("FASTEST", parsed.routes[0].label)
        assertEquals(62, parsed.routes[0].score)
        assertEquals("amber", parsed.routes[0].segments[0].colour)
        assertEquals("SAFEST", parsed.routes[1].label)
        assertEquals("green", parsed.routes[1].segments[0].colour)
        assertTrue(parsed.advisoryOnly)
        assertTrue(parsed.syntheticData)
        assertEquals("112", parsed.emergencyNumber)
        assertEquals("evening", parsed.timeBucket)
        assertNotNull(parsed.note)
    }

    @Test
    fun parseHotspotsGeoJson_respectsLonLatOrder() {
        val stream = javaClass.classLoader!!.getResourceAsStream("hotspots_sample.json")
            ?: error("Missing hotspots_sample.json")
        val raw = stream.bufferedReader(Charsets.UTF_8).use { it.readText() }

        val parsed = parseHotspotsGeoJson(raw)
        assertEquals(1, parsed.features.size)
        val cell = parsed.features[0]
        assertEquals("tdr1y", cell.geohash)
        assertEquals(12.9736, cell.lat, 0.0001)
        assertEquals(77.5966, cell.lon, 0.0001)
        assertEquals(3, cell.count)
        assertEquals("POOR_LIGHTING", cell.topCategory)
        assertEquals(1.0, cell.intensity, 0.0001)
    }

    @Test
    fun mapHttpErrorMessage_mapsStatusCodes() {
        val badReq = mapHttpErrorMessage(
            400,
            """{"error":"Validation failed","details":[{"path":"description","message":"Too long"}]}"""
        )
        assertEquals("description: Too long", badReq)

        val rateLimit = mapHttpErrorMessage(429, """{"error":"Too many"}""")
        assertEquals("Too many reports, try again later", rateLimit)

        val unauth = mapHttpErrorMessage(401, null)
        assertTrue(unauth.contains("log in", ignoreCase = true))

        val server = mapHttpErrorMessage(503, null)
        assertTrue(server.contains("503"))
    }

    @Test
    fun buildReportRequest_hasNoAuthHeaderOrUserFields() {
        val headers = buildReportHeaders()
        assertFalse(headers.keys.any { it.equals("Authorization", ignoreCase = true) })

        val body = buildReportRequestJson(
            category = "POOR_LIGHTING",
            lat = 12.9716,
            lon = 77.5946,
            description = "  Dark corner  "
        )
        assertEquals("POOR_LIGHTING", body.getString("category"))
        assertEquals(12.9716, body.getDouble("lat"), 0.0001)
        assertEquals(77.5946, body.getDouble("lon"), 0.0001)
        assertEquals("Dark corner", body.getString("description"))
        assertFalse(body.has("userId"))
        assertFalse(body.has("deviceId"))
        assertFalse(body.has("ip"))
    }
}
