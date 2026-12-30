""" The admin page must work with CSRF protection.

CKAN 2.12 always checks the token. CKAN 2.10 and 2.11 skip extensions by
default, and most test settings switch the check off, so it is switched on here.
"""

import pytest
from bs4 import BeautifulSoup

from ckan.plugins.toolkit import url_for
from ckan.tests import factories

PASSWORD = 'correct-password-123'


def read(response):
    return BeautifulSoup(response.body, 'html.parser')


def hidden_fields(form):
    """ The hidden fields of a form, as a browser would send them. """
    return {field['name']: field['value']
            for field in form.find_all('input', type='hidden')}


@pytest.fixture
def no_exemptions(monkeypatch):
    """ Forget the extensions that CKAN 2.10 and 2.11 skipped earlier.

    They are kept in a global object, so they outlive a change of the setting. """
    from ckan.config.middleware.flask_app import csrf

    monkeypatch.setattr(csrf, '_exempt_blueprints', set())


@pytest.fixture
def browser(app, no_exemptions):
    """ A client with cookies, logged in as a sysadmin. """
    user = factories.Sysadmin(password=PASSWORD)
    client = app.test_client()
    url = url_for('user.login')
    form = read(client.get(url)).find('input', attrs={'name': 'password'}).find_parent('form')
    client.post(url, data=dict(hidden_fields(form), login=user['name'], password=PASSWORD))
    return client


@pytest.mark.ckan_config('WTF_CSRF_ENABLED', True)
@pytest.mark.ckan_config('ckan.csrf_protection.ignore_extensions', False)
@pytest.mark.ckan_config('SESSION_COOKIE_DOMAIN', None)
@pytest.mark.usefixtures('with_plugins', 'clean_db')
class TestAdminPageWithCsrfProtection(object):

    def test_save_is_accepted(self, browser):
        url = url_for('admin_visualize.visualize_data')
        form = read(browser.get(url)).find('form', enctype='multipart/form-data')

        response = browser.post(url, data=dict(hidden_fields(form), color_1='#332288', save=''),
                                follow_redirects=False)

        assert response.status_code == 302

    def test_save_without_token_is_refused(self, browser):
        response = browser.post(url_for('admin_visualize.visualize_data'),
                                data={'color_1': '#332288', 'save': ''}, follow_redirects=False)

        assert response.status_code == 400

    @pytest.mark.xfail(raises=TypeError, strict=True,
                       reason='Reset fails on CKAN 2.10+: str is not a valid validator')
    def test_reset_is_accepted(self, browser):
        """ CKAN's confirm-action module posts to the link, with the token of the page. """
        page = read(browser.get(url_for('admin_visualize.visualize_data')))
        link = page.find('a', attrs={'data-module': 'confirm-action'})
        name = page.find('meta', attrs={'name': 'csrf_field_name'})['content']
        token = page.find('meta', attrs={'name': name})['content']

        response = browser.post(link['href'], data={name: token}, follow_redirects=False)

        assert response.status_code == 302
